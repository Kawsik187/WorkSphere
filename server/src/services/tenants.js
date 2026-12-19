import { Tenant, User, Event, transaction, models } from '../models/index.js'
import { repository } from '../repositories/index.js'
import { reject } from '../utils/http.js'
import { permissions, requirePermission } from '../policies/access.js'
import { capacity, entitlement, feature } from './entitlements.js'
export { capacity }

const publicFields =
  'name slug industry description size timezone ownerId logo brandColor createdAt'
export const missing = () => reject(404, 'Resource not found.', 'NOT_FOUND')
export const conflict = (message) => reject(409, message, 'CONFLICT')
export function audit(ctx, action, resourceType, resourceId, metadata = {}) {
  return ctx.db.audit.create({
    actorId: ctx.user._id,
    action,
    resourceType,
    resourceId,
    metadata,
    severity: ['ownership.transferred', 'workspace.deleted'].includes(action)
      ? 'high'
      : action.startsWith('member.') || action.startsWith('billing.')
        ? 'warning'
        : 'info',
  })
}
export async function resolve(user, slug, lock = false, joining = false) {
  const filter = { slug, status: 'active' }
  const tenant = await (
    lock
      ? Tenant.findOneAndUpdate(filter, { $inc: { revision: 1 } }, { returnDocument: 'after' })
      : Tenant.findOne(filter)
  )
    .select(publicFields + ' settings')
    .lean()
  if (!tenant) return null
  const db = repository(tenant._id)
  const member = await db.members.one({ userId: user._id, status: 'active' })
  if (!joining && !member) return null
  return { user, db, member, tenant }
}
export async function denied(user, slug) {
  const tenant = await Tenant.findOne({ slug, status: 'active' }, '_id').lean()
  if (tenant)
    await repository(tenant._id).audit.create({
      action: 'access.denied',
      severity: 'warning',
      resourceType: 'workspace',
    })
  await Event.create({ actorId: user._id, action: 'workspace.denied', severity: 'warning' })
  missing()
}
export async function mutate(ctx, permission, fn) {
  return transaction(async () => {
    const current = await resolve(ctx.user, ctx.tenant.slug, true)
    if (!current || current.tenant._id !== ctx.tenant._id) missing()
    requirePermission(current.member, permission)
    const result = await fn(current)
    ctx.event = current.event
    return result
  })
}
export async function list(user) {
  const ids = (await User.findById(user._id, 'workspaceIds').lean()).workspaceIds || []
  if (!ids.length) return []
  // This directory is a discovery index only. Check actual membership and tenant state.
  const tenants = await Tenant.find({ _id: { $in: ids }, status: 'active' }, 'name slug')
    .sort({ name: 1 })
    .lean()
  // Only this account's active memberships in the verified directory may supply a role.
  const memberships = await models.members
    .find(
      {
        tenantId: { $in: tenants.map((t) => t._id) },
        userId: user._id,
        status: 'active',
      },
      'tenantId role',
    )
    .lean()
  const roles = new Map(memberships.map((m) => [m.tenantId, m.role]))
  return tenants.filter((t) => roles.has(t._id)).map((t) => ({ ...t, role: roles.get(t._id) }))
}
export async function create(user, data) {
  try {
    return await transaction(async () => {
      const tenant = await Tenant.create({ ...data, ownerId: user._id, settings: { step: 2 } })
      const db = repository(tenant.id)
      await db.members.create({ userId: user._id, role: 'Owner' })
      await db.billing.create({ plan: 'Free', billingProvider: 'none' })
      await User.updateOne({ _id: user._id }, { $addToSet: { workspaceIds: tenant.id } })
      await audit({ db, user }, 'workspace.created', 'workspace', tenant.id)
      return { slug: tenant.slug, name: tenant.name, _id: tenant.id, role: 'Owner' }
    })
  } catch (err) {
    if (err.code === 11000) conflict('This workspace address is taken. Choose another.')
    throw err
  }
}
export async function detail(ctx) {
  const { member, tenant, db } = ctx
  const { settings, ...info } = tenant
  const { plan, features } = await entitlement(db)
  return {
    ...info,
    features,
    member,
    permissions: permissions(member.role),
    step: member.role === 'Owner' ? settings?.step : undefined,
    usage: await capacity(db, 'members', plan),
  }
}
export async function settings(ctx, data) {
  if (data.brandColor !== undefined || data.logo !== undefined) await feature(ctx.db, 'Branding')
  await Tenant.updateOne({ _id: ctx.tenant._id }, data)
  await audit(ctx, 'workspace.updated', 'workspace', ctx.tenant._id)
  return data
}
export async function members({ db, member }) {
  const rows = await db.members.list(
    { status: 'active' },
    '-tenantId -notificationSettings -digestDay',
  )
  const people = await User.find(
    { _id: { $in: rows.map((m) => m.userId) }, status: 'active' },
    member.role === 'Owner' ? 'name email avatar' : 'name avatar',
  ).lean()
  const byId = new Map(people.map((p) => [p._id, p]))
  return rows.map((m) => ({
    ...m,
    name: byId.get(m.userId)?.name,
    email: byId.get(m.userId)?.email,
    avatar: byId.get(m.userId)?.avatar,
  }))
}
export async function profile(ctx, data) {
  const { db, member } = ctx
  const updated = await db.members.update({ _id: member._id }, data)
  await audit(ctx, 'profile.updated', 'membership', member._id)
  return updated
}
