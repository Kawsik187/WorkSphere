import { Router } from 'express'
import mongoose from 'mongoose'
import { z } from 'zod'
import { Tenant, User, Event, models, transaction } from '../models/index.js'
import { repository } from '../repositories/index.js'
import { authenticated } from '../middleware/auth.js'
import { throttle } from '../middleware/tenant.js'
import { plans } from '../config/index.js'
import { effective, usage } from '../services/entitlements.js'
import { page, search, pattern } from '../services/audit.js'
import { publish } from '../sockets/live.js'
import { missing, conflict } from '../services/tenants.js'
import { ok, reject } from '../utils/http.js'
export const admin = Router()
const status = z.enum(['active', 'suspended'])
export const change = z.strictObject({ status, reason: z.string().trim().min(5).max(300) })
export const directory = z.strictObject({
  page,
  q: search,
  status: status.optional(),
  plan: z.enum(Object.keys(plans)).optional(),
})
export const history = z.strictObject({ page })
const fields = 'name slug status ownerId createdAt'
admin.use(
  authenticated,
  throttle(90, (r) => r.auth.user._id),
  (req, res, next) => {
    const user = req.auth.user
    if (!user.isEmailVerified || user.globalRole !== 'SuperAdmin')
      reject(403, 'Platform administration requires Super Admin access.', 'FORBIDDEN')
    if (!['/tenants', '/audit-logs'].includes(req.path)) z.strictObject({}).parse(req.query)
    next()
  },
)
const base = { status: { $in: ['active', 'suspended'] } }
admin.get('/dashboard', async (req, res) => {
  const since = new Date(Date.now() - 30 * 86400000)
  const tenants = await Tenant.find(base, 'status createdAt').lean()
  const ids = tenants.map((t) => t._id)
  const subscriptions = await models.billing
    .find(
      { tenantId: { $in: ids } },
      'status plan billingProvider currentPeriodEnd stripeSubscriptionId',
    )
    .lean()
  const distribution = Object.fromEntries(Object.keys(plans).map((k) => [k, 0]))
  let testMRR = 0,
    paid = 0
  for (const sub of subscriptions) {
    const plan = effective(sub)
    distribution[plan]++
    if (plan !== 'Free' && sub.status === 'active') {
      paid++
      if (sub.billingProvider === 'stripe') testMRR += plans[plan].price
    }
  }
  const active = tenants.filter((t) => t.status === 'active').length
  ok(res, {
    total: ids.length,
    active,
    suspended: ids.length - active,
    registrations: tenants.filter((t) => t.createdAt >= since).length,
    users: await User.countDocuments(),
    paid,
    distribution,
    testMRR,
    failures: await models.receipts.countDocuments({
      tenantId: { $in: ids },
      kind: 'invoice.payment_failed',
      createdAt: { $gte: since },
    }),
  })
})
async function info(t) {
  const db = repository(t._id)
  const sub = await db.billing.one(
    {},
    'status plan billingProvider currentPeriodEnd cancelAtPeriodEnd stripeSubscriptionId',
  )
  const owner = await User.findById(t.ownerId, 'name email -_id').lean()
  return {
    ...t,
    owner,
    plan: effective(sub),
    billingStatus: sub?.status,
    provider: sub?.billingProvider,
    periodEnd: sub?.currentPeriodEnd,
    cancelling: sub?.cancelAtPeriodEnd,
    usage: await usage(db, effective(sub)),
  }
}
admin.get('/tenants', async (req, res) => {
  const { q, status, plan, page } = directory.parse(req.query)
  const where = { ...base, ...(status && { status }) }
  if (q) where.$or = [{ name: pattern(q) }, { slug: pattern(q) }]
  if (plan)
    where._id = {
      $in: (
        await models.billing
          .find({}, 'tenantId plan status billingProvider currentPeriodEnd stripeSubscriptionId')
          .sort({ createdAt: -1 })
          .limit(5000)
          .lean()
      )
        .filter((s) => effective(s) === plan)
        .map((s) => s.tenantId),
    }
  const data = await Tenant.find(where, fields)
    .sort({ createdAt: -1, _id: 1 })
    .skip((page - 1) * 15)
    .limit(16)
    .lean()
  ok(res, {
    rows: await Promise.all(data.slice(0, 15).map(info)),
    more: data.length > 15,
    plans: Object.keys(plans),
  })
})
admin.get('/tenants/:id', async (req, res) => {
  const tenant = await Tenant.findOne(
    { ...base, _id: z.uuid().parse(req.params.id) },
    fields,
  ).lean()
  if (!tenant) missing()
  ok(res, await info(tenant))
})
admin.patch('/tenants/:id/status', async (req, res) => {
  const _id = z.uuid().parse(req.params.id),
    actorId = req.auth.user._id
  const { status, reason } = change.parse(req.body)
  const suspended = status === 'suspended'
  const action = suspended ? 'workspace.suspended' : 'workspace.reactivated'
  const severity = suspended ? 'high' : 'info'
  await transaction(async () => {
    if (
      !(await User.exists({
        _id: actorId,
        globalRole: 'SuperAdmin',
        status: 'active',
        isEmailVerified: true,
      }))
    )
      reject(403, 'Access revoked.')
    const t = await Tenant.findOneAndUpdate(
      { _id, status: suspended ? 'active' : 'suspended' },
      { $set: { status }, $inc: { revision: 1 } },
    )
    if (!t) conflict('Workspace unavailable or already in that state.')
    await Event.create({ action, actorId, resourceId: _id, reason, severity })
    await repository(_id).audit.create({
      action,
      resourceType: 'workspace',
      resourceId: _id,
      severity,
    })
  })
  await publish(req.app.locals.live, { tenant: { _id } }, 'membership.updated')
  if (!suspended) req.app.locals.jobs?.schedule(_id)
  ok(res, { status })
})
admin.get('/audit-logs', async (req, res) => {
  const { page } = history.parse(req.query)
  const rows = await Event.find({}, 'action reason severity actorId resourceId createdAt')
    .sort({ createdAt: -1, _id: 1 })
    .skip((page - 1) * 25)
    .limit(26)
    .lean()
  ok(res, { rows: rows.slice(0, 25), more: rows.length > 25 })
})
admin.get('/system-health', async (req, res) => {
  await mongoose.connection.db.admin().ping()
  ok(res, {
    database: 'connected',
    uptime: Math.floor(process.uptime()),
    connections: req.app.locals.live?.engine.clientsCount ?? 0,
    jobs: (await req.app.locals.jobs?.health()) || { mode: 'disabled', workers: 0 },
  })
})
