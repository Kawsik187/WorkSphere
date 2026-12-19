import { permissions, visibleProjects } from '../policies/access.js'
import { User } from '../models/index.js'
import { limitReached, feature } from './entitlements.js'
import { audit, capacity, missing } from './tenants.js'
import { sendNotice } from './notifications.js'

export async function list(ctx) {
  const ids = (
    await ctx.db.projects.list(visibleProjects(ctx.user._id), '_id', { limit: 5000 })
  ).map((p) => p._id)
  const rules = await ctx.db.automations.list(
    {
      createdBy: ctx.user._id,
      $or: [{ 'conditions.projectId': null }, { 'conditions.projectId': { $in: ids } }],
    },
    '-tenantId',
  )
  const history = await ctx.db.executions.list(
    { projectId: { $in: ids }, ruleId: { $in: rules.map((r) => r._id) } },
    '-tenantId -eventKey',
    { limit: 100, sort: { createdAt: -1 } },
  )
  const { limit, count } = await capacity(ctx.db, 'rules')
  return { rules, history, limit, count }
}
async function own(ctx, id) {
  const row = await ctx.db.automations.one({ _id: id, createdBy: ctx.user._id })
  if (!row) missing()
  if (
    row.conditions?.projectId &&
    !(await ctx.db.projects.one({
      _id: row.conditions.projectId,
      ...visibleProjects(ctx.user._id),
    }))
  )
    missing()
  return row
}
export async function save(ctx, data, id) {
  const { db, user } = ctx
  if (id) await own(ctx, id)
  const { limit, count } = await capacity(db, 'rules')
  if (!id && count >= limit) limitReached('rules')
  if (data.enabled || data.actions) await feature(db, 'Automations')
  const c = data.conditions
  if (
    c?.projectId &&
    !(await db.projects.one({
      _id: c.projectId,
      status: { $ne: 'Archived' },
      ...visibleProjects(user._id),
    }))
  )
    missing()
  if (c?.assigneeId && !(await db.members.one({ status: 'active', userId: c.assigneeId })))
    missing()
  const row = id
    ? await db.automations.update({ _id: id }, data)
    : await db.automations.create({ ...data, createdBy: user._id })
  await audit(ctx, id ? 'automation.updated' : 'automation.created', 'automation', row._id)
  return { id: row._id }
}
export async function remove(ctx, data, id) {
  await own(ctx, id)
  await ctx.db.automations.remove({ _id: id })
  await audit(ctx, 'automation.deleted', 'automation', id)
  return { id }
}
export function matches(c, p, t, risk) {
  return (
    (!c.projectId || p._id === c.projectId) &&
    (!c.status || t?.status === c.status) &&
    (!c.assigneeId || t?.assigneeId === c.assigneeId) &&
    (!c.priorities?.length || c.priorities.includes(t?.priority)) &&
    (!c.riskLevel || risk?.riskLevel === c.riskLevel) &&
    (c.threshold == null || risk?.riskScore >= c.threshold)
  )
}
const canSee = (p, id) => p.visibility === 'Workspace' || p.memberIds.includes(id)
async function perform(ctx, rule, p, t, risk, key) {
  const { db } = ctx
  const actor = await db.members.one({ userId: rule.createdBy, status: 'active' })
  if (
    !actor ||
    !permissions(actor.role).includes('automations.manage') ||
    !canSee(p, rule.createdBy)
  )
    return 'Creator no longer authorized'
  if (!(await User.exists({ _id: rule.createdBy, status: 'active', isEmailVerified: true })))
    return 'Creator account unavailable'
  const a = rule.actions
  if (['notify', 'manager'].includes(a.type)) {
    const userId = a.type === 'manager' ? p.managerId : rule.createdBy
    const recipient = userId && (await db.members.one({ userId, status: 'active' }))
    if (
      !recipient ||
      !canSee(p, userId) ||
      (risk && !permissions(recipient.role).includes('risks.read'))
    )
      return 'Recipient unavailable'
    await sendNotice(
      ctx,
      {
        userId,
        projectId: p._id,
        type: risk ? 'riskRule' : 'automation',
        priority: risk?.riskLevel === 'Critical' ? 'Critical' : 'Important',
        resourceType: t ? 'task' : 'project',
        resourceId: t?._id || p._id,
        title: 'Automation · ' + rule.name,
        deduplicationKey: 'rule:' + rule._id + ':' + key,
      },
      recipient,
    )
    return null
  }
  if (!t) return 'Task required'
  if (
    (a.type === 'label' && t.tags?.includes(a.value)) ||
    (a.type === 'priority' && t.priority === a.value)
  )
    return null
  if (a.type === 'label' && t.tags?.length >= 24) return 'Label limit reached'
  const change =
    a.type === 'priority' ? { $set: { priority: a.value } } : { $addToSet: { tags: a.value } }
  const saved = await db.tasks.update(
    { _id: t._id, projectId: p._id },
    { ...change, $inc: { version: 1 } },
  )
  if (!saved) return 'Task unavailable'
  Object.assign(t, saved)
  await db.activity.create({
    userId: rule.createdBy,
    projectId: p._id,
    taskId: t._id,
    action: 'automation.applied',
    summary: 'Automation updated #' + t.taskNumber,
  })
  return null
}
// Actions never dispatch further automation events.
export async function run(ctx, trigger, p, t, key, risk, depth = 0, previous) {
  if (depth >= 1 || p.status === 'Archived') return
  if (!ctx.activeRules) {
    const rules = await ctx.db.automations.list({ enabled: true })
    ctx.activeRules = rules.length ? rules.slice(0, (await capacity(ctx.db, 'rules')).limit) : []
  }
  for (const rule of ctx.activeRules.filter((r) => r.trigger === trigger)) {
    const c = rule.conditions || {}
    if (!matches(c, p, t, risk) || (previous && matches(c, p, t, previous))) continue
    const identity = { ruleId: rule._id, eventKey: trigger + ':' + key }
    if (await ctx.db.executions.one(identity, '_id')) continue
    const message = await perform(ctx, rule, p, t, risk, identity.eventKey)
    await ctx.db.executions.create({
      ...identity,
      projectId: p._id,
      taskId: t?._id,
      trigger,
      status: message ? 'Failed' : 'Succeeded',
      message: message || rule.actions.type,
    })
  }
}
