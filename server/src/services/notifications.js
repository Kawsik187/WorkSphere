import { permissions, visibleProjects } from '../policies/access.js'
import { reject } from '../utils/http.js'
import { localDay } from './scoring.js'
import { User, Tenant } from '../models/index.js'
import { repository } from '../repositories/index.js'
import { mail } from './mail.js'
import { env, log } from '../config/index.js'
import { entitlement } from './entitlements.js'

const defaults = { important: true, general: true, digest: false, quiet: false, start: 22, end: 8 }
export const settings = ({ member }) => ({ ...defaults, ...member.notificationSettings })
export async function preferences({ db, member }, data) {
  await db.members.update({ _id: member._id }, { notificationSettings: data })
  return data
}
const hour = (zone, now) =>
  Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(
      now,
    ),
  )
export function quietUntil(p, zone, now = new Date()) {
  if (!p.quiet) return now
  const end = new Date(now)
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    hourCycle: 'h23',
  })
  for (let i = 0; i < 1500; i++) {
    const h = Number(clock.format(end))
    if (!(p.start < p.end ? h >= p.start && h < p.end : h >= p.start || h < p.end)) break
    end.setTime(end.getTime() + 60000)
  }
  return end
}
export async function sendNotice({ db, tenant }, notice, known) {
  const member = known || (await db.members.one({ userId: notice.userId, status: 'active' }))
  if (!member || member.userId !== notice.userId || member.status !== 'active') return false
  const p = settings({ member })
  if (notice.priority !== 'Critical' && !p[notice.priority.toLowerCase()]) return false
  const key = { userId: notice.userId, deduplicationKey: notice.deduplicationKey }
  const existing = await db.notifications.one(key, '_id')
  if (existing) {
    if (notice.priority === 'General')
      await db.notifications.update(key, {
        $inc: { items: 1 },
        $set: { isRead: false, readAt: null, deliverAt: quietUntil(p, tenant.timezone) },
      })
    return false
  }
  await db.notifications.create({
    ...notice,
    items: 1,
    deliverAt: notice.priority === 'Critical' ? new Date() : quietUntil(p, tenant.timezone),
  })
  return true
}
async function scope({ db, user, member }) {
  const risk =
    permissions(member.role).includes('risks.read') &&
    (await entitlement(db)).features.includes('Risk detection')
  const ids = (await db.projects.list(visibleProjects(user._id), '_id', { limit: 5000 })).map(
    (p) => p._id,
  )
  return {
    userId: user._id,
    $and: [
      { $or: [{ projectId: null }, { projectId: { $in: ids } }] },
      { $or: [{ deliverAt: null }, { deliverAt: { $lte: new Date() } }] },
    ],
    type: {
      $nin: [
        ...(!risk ? ['risk', 'riskRule'] : []),
        ...(member.role === 'Owner' ? [] : ['billing']),
      ],
    },
  }
}
export async function inbox(ctx, id, { priority, read, page = 1 } = {}) {
  const filter = await scope(ctx)
  const unread = await ctx.db.notifications.count({ ...filter, isRead: false })
  const rows = await ctx.db.notifications.aggregate(
    { ...filter, ...(priority && { priority }), ...(read && { isRead: read === 'read' }) },
    [
      { $sort: { createdAt: -1, _id: -1 } },
      { $skip: (page - 1) * 30 },
      { $limit: 31 },
      {
        $project: {
          title: 1,
          priority: 1,
          type: 1,
          projectId: 1,
          resourceId: 1,
          resourceType: 1,
          isRead: 1,
          createdAt: 1,
          message: 1,
          items: 1,
        },
      },
    ],
  )
  return { unread, rows: rows.slice(0, 30), more: rows.length > 30 }
}
export async function mark(ctx, data, id) {
  const filter = await scope(ctx)
  if (id && !(await ctx.db.notifications.one({ ...filter, _id: id }, '_id')))
    reject(404, 'Notification unavailable.')
  await ctx.db.notifications.many(
    { ...filter, ...(id && { _id: id }), isRead: false },
    { isRead: true, readAt: new Date() },
  )
  return { ok: true }
}
export async function security(event) {
  const user = await User.findById(event.actorId, 'workspaceIds').lean()
  if (!user?.workspaceIds?.length) return
  for (const tenant of await Tenant.find(
    { _id: { $in: user.workspaceIds }, status: 'active' },
    'timezone',
  ).lean()) {
    const db = repository(tenant._id)
    if (!(await db.members.one({ userId: user._id, status: 'active' }))) continue
    await db.audit.create({
      actorId: user._id,
      action: event.action,
      resourceType: 'account',
      severity: event.action === 'refresh.rejected' ? 'high' : 'info',
    })
    await sendNotice(
      { tenant, db },
      {
        userId: user._id,
        type: 'security',
        priority: 'Critical',
        title: 'Account security · ' + event.action,
        deduplicationKey: 'security:' + event._id,
      },
    )
  }
}
export async function digests({ db, tenant }, now = new Date()) {
  const day = localDay(tenant.timezone, now)
  if (hour(tenant.timezone, now) < 8) return
  for (const member of await db.members.list({
    status: 'active',
    'notificationSettings.digest': true,
    digestDay: { $ne: day },
  })) {
    if (quietUntil(settings({ member }), tenant.timezone, now) > now) continue
    const user = await User.findOne(
      { _id: member.userId, status: 'active', isEmailVerified: true },
      'email',
    ).lean()
    if (!user) continue
    const count = await db.notifications.count({
      ...(await scope({ db, member, user })),
      isRead: false,
    })
    if (
      !count ||
      !(await Tenant.exists({ _id: tenant._id, status: 'active' })) ||
      !(await db.members.update(
        {
          _id: member._id,
          status: 'active',
          'notificationSettings.digest': true,
          digestDay: { $ne: day },
        },
        { digestDay: day },
      ))
    )
      continue
    const sent = await mail(
      user.email,
      'WorkSphere daily digest · ' + day,
      tenant.name +
        ' · ' +
        count +
        ' unread notifications. Review them at ' +
        env.CLIENT_URL +
        '/app/' +
        tenant.slug +
        '/notifications',
    )
    if (sent === false) log.warn('Digest delivery failed')
  }
}
