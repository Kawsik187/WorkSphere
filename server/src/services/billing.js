import Stripe from 'stripe'
import { randomUUID } from 'node:crypto'
import { env, plans, demo } from '../config/index.js'
import { models, Tenant, transaction } from '../models/index.js'
import { repository } from '../repositories/index.js'
import { effective, usage } from './entitlements.js'
import { audit, conflict, missing, mutate } from './tenants.js'
import { reject } from '../utils/http.js'
import { sendNotice } from './notifications.js'

export const stripe = env.STRIPE_SECRET_KEY
  ? new Stripe(env.STRIPE_SECRET_KEY, { timeout: 10000, maxNetworkRetries: 1 })
  : null
const prices = () => ({ Pro: env.STRIPE_PRO_PRICE_ID, Enterprise: env.STRIPE_ENTERPRISE_PRICE_ID })
const active = (status) => ['active', 'trialing'].includes(status)
export async function summary(ctx) {
  const { db } = ctx
  const sub = (await db.billing.one()) || { status: 'inactive' }
  const plan = effective(sub)
  return {
    plans,
    usage: await usage(db, plan),
    plan,
    periodStart: sub.currentPeriodStart,
    status: sub.status,
    periodEnd: sub.currentPeriodEnd,
    cancelAtPeriodEnd: !!sub.cancelAtPeriodEnd,
    mode: stripe ? 'stripe' : demo && sub.billingProvider !== 'stripe' ? 'demo' : 'disabled',
    portal: !!(stripe && sub.stripeCustomerId),
    subscribed:
      !!sub.stripeSubscriptionId && !['canceled', 'incomplete_expired'].includes(sub.status),
    invoices: await db.receipts.list(
      { invoiceId: { $ne: null } },
      'invoiceId amount currency status url createdAt',
      { sort: { createdAt: -1 }, limit: 50 },
    ),
  }
}
export async function simulate(ctx, { plan }) {
  const sub = await ctx.db.billing.one()
  if (!sub) reject(503, 'Subscription unavailable.')
  if (!demo || stripe || sub.billingProvider === 'stripe')
    reject(403, 'Local billing simulation is disabled.')
  if (sub.plan === plan) conflict('This is already your plan.')
  await ctx.db.billing.update(
    {},
    { plan, status: 'active', billingProvider: 'demo', cancelAtPeriodEnd: false },
  )
  await audit(ctx, 'billing.simulated', 'subscription', sub._id, { from: sub.plan, plan })
  return { plan }
}
export async function session(ctx, plan, client = stripe) {
  if (!client) reject(503, 'Stripe test mode is not configured.', 'BILLING_DISABLED')
  const { tenant, user } = ctx
  const back = env.CLIENT_URL + '/app/' + tenant.slug + '/billing'
  const current = await ctx.db.billing.one()
  if (!current) reject(503, 'Subscription unavailable.')
  if (
    plan &&
    current.stripeSubscriptionId &&
    !['canceled', 'incomplete_expired'].includes(current.status)
  )
    conflict('Manage your existing subscription in the portal.')
  let customer = current.stripeCustomerId
  if (!customer) {
    if (!plan) conflict('Start checkout first.')
    customer = (
      await client.customers.create(
        { name: tenant.name, email: user.email, metadata: { workspace: tenant._id } },
        { idempotencyKey: 'customer-' + tenant._id },
      )
    ).id
  }
  const reservation = await mutate(ctx, 'billing.manage', async (fresh) => {
    const sub = await fresh.db.billing.one()
    if (sub.stripeCustomerId && sub.stripeCustomerId !== customer)
      conflict('Billing changed. Refresh and retry.')
    if (!sub.stripeCustomerId)
      await fresh.db.billing.update(
        {},
        { stripeCustomerId: customer, billingProvider: 'stripe', plan: 'Free' },
      )
    if (
      plan &&
      sub.stripeSubscriptionId &&
      !['canceled', 'incomplete_expired'].includes(sub.status)
    )
      conflict('Use the customer portal for this subscription.')
    let key = sub.checkoutKey,
      until = sub.checkoutUntil
    if (plan) {
      if (sub.checkoutUntil > new Date()) {
        if (sub.checkoutPlan !== plan)
          conflict('A different checkout is pending. Finish it or wait for expiry.')
      } else {
        key = randomUUID()
        until = new Date(Date.now() + 3600000)
        await fresh.db.billing.update(
          {},
          { checkoutKey: key, checkoutPlan: plan, checkoutUntil: until },
        )
      }
    }
    await audit(fresh, plan ? 'billing.checkout' : 'billing.portal', 'subscription', sub._id, {
      plan,
    })
    return { key, until }
  })
  if (!plan)
    return { url: (await client.billingPortal.sessions.create({ customer, return_url: back })).url }
  const subscriptions = await client.subscriptions.list({ customer, status: 'all', limit: 100 })
  if (subscriptions.data.some((s) => !['canceled', 'incomplete_expired'].includes(s.status)))
    conflict('A subscription already exists. Open the billing portal.')
  const pending = await client.checkout.sessions.list({ customer, status: 'open', limit: 1 })
  if (pending.data.length) {
    const [open] = pending.data
    if (open.metadata?.checkoutKey !== reservation.key)
      conflict('An earlier checkout is still pending.')
    return { url: open.url }
  }
  const result = await client.checkout.sessions.create(
    {
      mode: 'subscription',
      customer,
      client_reference_id: tenant._id,
      expires_at: Math.floor(reservation.until.getTime() / 1000),
      metadata: { checkoutKey: reservation.key },
      subscription_data: { metadata: { workspace: tenant._id } },
      line_items: [{ price: prices()[plan], quantity: 1 }],
      success_url: back + '?checkout=returned',
      cancel_url: back + '?checkout=cancelled',
    },
    { idempotencyKey: 'checkout-' + reservation.key },
  )
  return { url: result.url }
}
const kinds = [
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
  'checkout.session.completed',
]
const idOf = (value) => (typeof value === 'string' ? value : value?.id)
export async function webhook(raw, signature, client = stripe) {
  if (!client) reject(503, 'Stripe test mode is not configured.')
  let event
  try {
    event = client.webhooks.constructEvent(raw, signature, env.STRIPE_WEBHOOK_SECRET)
  } catch {
    reject(400, 'Invalid Stripe signature.')
  }
  if (event.livemode !== false) reject(400, 'Test events only.')
  if (!kinds.includes(event.type)) return { ignored: true }
  const item = event.data.object,
    customer = idOf(item.customer)
  if (!customer) return { ignored: true }
  // Only a server-created customer binding can identify a workspace.
  const binding = await models.billing.findOne({ stripeCustomerId: customer }, 'tenantId').lean()
  if (!binding) return { ignored: true }
  const db = repository(binding.tenantId)
  if (await db.receipts.one({ eventId: event.id })) return { duplicate: true }

  const subId = event.type.startsWith('customer.subscription.')
    ? item.id
    : idOf(item.subscription || item.parent?.subscription_details?.subscription)
  if (!subId) return { ignored: true }
  return sync(client, binding, customer, subId, event)
}
export async function reconcile(tenantId, client = stripe) {
  if (!client) return
  const sub = await repository(tenantId).billing.one({ billingProvider: 'stripe' })
  if (!sub?.stripeSubscriptionId || ['canceled', 'incomplete_expired'].includes(sub.status)) return
  return sync(client, { tenantId }, sub.stripeCustomerId, sub.stripeSubscriptionId)
}
async function sync(client, binding, customer, subId, event, attempt = 0) {
  const db = repository(binding.tenantId)
  const snapshot = await db.billing.one({ stripeCustomerId: customer })
  if (!snapshot) missing()
  const sub = await client.subscriptions.retrieve(subId)
  if (
    sub.id !== subId ||
    idOf(sub.customer) !== customer ||
    sub.metadata?.workspace !== binding.tenantId ||
    sub.livemode !== false
  )
    reject(400, 'Subscription binding mismatch.')
  const line = sub.items.data[0]
  const plan = Object.keys(prices()).find((k) => prices()[k] && prices()[k] === line?.price?.id)
  if (
    !plan ||
    sub.items.data.length !== 1 ||
    (line.quantity ?? 1) !== 1 ||
    !Number.isSafeInteger(line.current_period_start) ||
    !Number.isSafeInteger(line.current_period_end) ||
    line.current_period_start < 0 ||
    line.current_period_end <= line.current_period_start ||
    line.current_period_end > 8640000000000
  )
    reject(400, 'Unrecognized subscription price or period.')
  const next = {
    plan: active(sub.status) ? plan : 'Free',
    status: sub.status,
    billingProvider: 'stripe',
    stripeSubscriptionId: subId,
    currentPeriodStart: new Date(line.current_period_start * 1000),
    currentPeriodEnd: new Date(line.current_period_end * 1000),
    cancelAtPeriodEnd: !!sub.cancel_at_period_end,
  }
  if (!event && Object.keys(next).every((key) => String(snapshot[key]) === String(next[key])))
    return
  const result = await transaction(async () => {
    const tenant = await Tenant.findOneAndUpdate(
      { _id: binding.tenantId, status: event ? { $ne: 'deleted' } : 'active' },
      { $inc: { revision: 1 } },
      { returnDocument: 'after' },
    ).lean()
    if (!tenant) return { ignored: true }
    const previous = await db.billing.one({ stripeCustomerId: customer })
    if (!previous) missing()
    if (event && (await db.receipts.one({ eventId: event.id }))) return { duplicate: true }
    if (+previous.updatedAt !== +snapshot.updatedAt) return { retry: true }
    const different = previous.stripeSubscriptionId && previous.stripeSubscriptionId !== subId
    if (event) {
      const invoice = event.type.startsWith('invoice.'),
        item = event.data.object
      const stale =
        event.created < previous.lastEventAt ||
        (different && !['canceled', 'incomplete_expired'].includes(previous.status))
      await db.receipts.create({
        eventId: event.id,
        kind: event.type,
        ...(invoice && {
          invoiceId: item.id,
          amount: item.amount_paid || 0,
          currency: item.currency,
          status: item.status,
          url: /^https:\/\/invoice\.stripe\.com\//.test(item.hosted_invoice_url)
            ? item.hosted_invoice_url
            : undefined,
        }),
      })
      if (stale) return { ignored: true }
    } else if (different) return { ignored: true }
    await db.billing.update(
      {},
      { ...next, checkoutUntil: null, ...(event && { lastEventAt: event.created }) },
    )
    const failed = event?.type === 'invoice.payment_failed'
    await db.audit.create({
      action: 'billing.' + (event?.type || 'reconciled'),
      resourceType: 'subscription',
      resourceId: previous._id,
      metadata: { plan: next.plan, status: sub.status },
      severity: failed ? 'warning' : 'info',
    })
    if (
      tenant.status === 'active' &&
      (failed || previous.status !== sub.status || previous.plan !== next.plan)
    )
      await sendNotice(
        { tenant, db },
        {
          userId: tenant.ownerId,
          type: 'billing',
          priority: 'Important',
          title: failed ? 'Subscription payment failed' : 'Subscription updated',
          deduplicationKey: 'billing:' + (event?.id || subId + ':' + snapshot.updatedAt.getTime()),
        },
      )
    return { received: true }
  })
  if (!result.retry) return result
  if (attempt >= 2) conflict('Billing changed during reconciliation. Retry.')
  return sync(client, binding, customer, subId, event, attempt + 1)
}
