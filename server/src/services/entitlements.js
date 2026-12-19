import { plans, env, prod } from '../config/index.js'
import { reject } from '../utils/http.js'

export function effective(sub) {
  if (
    !sub ||
    !Object.hasOwn(plans, sub.plan) ||
    !['active', 'trialing'].includes(sub.status) ||
    (prod && sub.billingProvider !== 'stripe')
  )
    return 'Free'
  if (
    sub.billingProvider === 'stripe' &&
    (!sub.stripeSubscriptionId ||
      !(sub.currentPeriodEnd instanceof Date && sub.currentPeriodEnd.getTime() > Date.now()))
  )
    return 'Free'
  return sub.plan
}
export async function entitlement(db) {
  const sub = await db.billing.one()
  const plan = effective(sub)
  return { plan, features: plans[plan].features, status: sub?.status }
}
export async function feature(db, key) {
  const state = await entitlement(db)
  if (!state.features.includes(key))
    reject(
      403,
      'This feature requires a higher plan. Ask your workspace owner to review Billing.',
      state.status === 'active' ? 'FEATURE_NOT_AVAILABLE' : 'SUBSCRIPTION_INACTIVE',
    )
}
export async function capacity(db, kind, plan) {
  plan ??= (await entitlement(db)).plan
  const limit = kind === 'storage' ? env.MAX_TENANT_STORAGE : plans[plan][kind]
  const count =
    kind === 'storage'
      ? (
          await db.attachments.aggregate({}, [{ $group: { _id: null, total: { $sum: '$size' } } }])
        )[0]?.total || 0
      : await db[kind === 'rules' ? 'automations' : kind].count(
          kind === 'rules'
            ? {}
            : kind === 'members'
              ? { status: 'active' }
              : { status: { $ne: 'Archived' } },
        )
  return { count, limit, remaining: Math.max(0, limit - count), over: Math.max(0, count - limit) }
}
export async function usage(db, plan) {
  plan ??= (await entitlement(db)).plan
  const keys = ['members', 'projects', 'rules', 'storage']
  const counts = await Promise.all(keys.map((key) => capacity(db, key, plan)))
  return Object.fromEntries(keys.map((key, i) => [key, counts[i]]))
}
export function limitReached(kind) {
  reject(
    409,
    'Workspace ' + kind + ' limit reached. Reduce usage or ask the owner to upgrade.',
    'PLAN_LIMIT_REACHED',
  )
}
export async function enforce(db, kind, amount = 1) {
  if ((await capacity(db, kind)).remaining < amount) limitReached(kind)
}
