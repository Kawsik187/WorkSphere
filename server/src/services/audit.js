import { z } from 'zod'
import { missing, audit } from './tenants.js'
import { feature, entitlement } from './entitlements.js'
import { requirePermission } from '../policies/access.js'

export const page = z.coerce.number().int().min(1).max(100000).default(1)
export const search = z.string().trim().max(80).optional()
export const filters = z
  .strictObject({
    page,
    q: search,
    severity: z.enum(['info', 'warning', 'high', 'critical']).optional(),
    action: search,
    actor: z.uuid().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, 'Check the date range.')
export const pattern = (value) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
const safe = { _id: 1, timestamp: 1, severity: 1, actorId: 1, action: 1, resourceType: 1 }
async function query(ctx, { actor, from, to, action, severity, q }) {
  if (actor || from || to) await feature(ctx.db, 'Advanced audit filters')
  const where = {}
  if (actor) where.actorId = actor
  if (action) where.action = action
  if (severity) where.severity = severity
  if (q) where.$or = [{ action: pattern(q) }, { resourceType: pattern(q) }]
  if (from || to)
    where.timestamp = {
      ...(from && { $gte: new Date(from) }),
      ...(to && { $lt: new Date(Date.parse(to) + 86400000) }),
    }
  return where
}
export async function overview(ctx) {
  const { db } = ctx
  const since = new Date(Date.now() - 30 * 86400000)
  const events = await db.audit.aggregate({ timestamp: { $gte: since } }, [
    { $group: { _id: '$action', count: { $sum: 1 } } },
  ])
  const count = (expr) => events.filter((e) => expr.test(e._id)).reduce((n, r) => n + r.count, 0)
  return {
    members: await db.members.count({ status: 'active' }),
    events: count(/./),
    changes: count(/^(member\.|invitation\.)/),
    roles: count(/^member\.role$/),
    denied: count(/^access\.denied$/),
    recent: await db.audit.list({}, safe, { limit: 5, sort: { timestamp: -1 } }),
  }
}
export async function logs(ctx, id, f) {
  if (id) {
    const row = await ctx.db.audit.one(
      { _id: id },
      { ...safe, 'metadata.role': 1, 'metadata.plan': 1, 'metadata.status': 1 },
    )
    if (!row) missing()
    return row
  }
  const where = await query(ctx, f)
  const rows = await ctx.db.audit.aggregate(where, [
    { $sort: { timestamp: -1, _id: -1 } },
    { $skip: (f.page - 1) * 20 },
    { $limit: 21 },
    { $project: safe },
  ])
  const types = await ctx.db.audit.aggregate({}, [
    { $group: { _id: '$action' } },
    { $sort: { _id: 1 } },
  ])
  const extended = (await entitlement(ctx.db)).features.includes('Extended reporting')
  const report = extended
    ? await ctx.db.audit.aggregate(where, [{ $group: { _id: '$severity', count: { $sum: 1 } } }])
    : undefined
  return {
    rows: rows.slice(0, 20),
    more: rows.length > 20,
    actions: types.map((t) => t._id),
    report,
  }
}
export async function exportLog(req, res) {
  const ctx = req.workspace
  requirePermission(ctx.member, 'audit.read')
  requirePermission(ctx.member, 'export.read')
  const where = await query(ctx, req.filters)
  const rows = await ctx.db.audit.list(where, safe, {
    limit: 5000,
    sort: { timestamp: -1, _id: -1 },
  })
  await audit(ctx, 'audit.exported', 'workspace', ctx.tenant._id, { count: rows.length })
  const csv = [
    ['UTC', 'Severity', 'Event', 'Resource type', 'Actor ID'],
    ...rows.map((r) => [
      r.timestamp.toISOString(),
      r.severity,
      r.action,
      r.resourceType,
      r.actorId || 'System',
    ]),
  ]
  res
    .attachment('workspace-audit.csv')
    .type('text/csv')
    .send(
      csv
        .map((row) =>
          row
            .map(
              (cell) =>
                '"' +
                String(cell ?? '')
                  .replace(/^([=+@-])/, "'$1")
                  .replaceAll('"', '""') +
                '"',
            )
            .join(','),
        )
        .join('\r\n') + '\r\n',
    )
}
