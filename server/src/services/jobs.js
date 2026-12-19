import { entitlement } from './entitlements.js'
import { Tenant, transaction } from '../models/index.js'
import { repository } from '../repositories/index.js'
import { log } from '../config/index.js'
import { permissions } from '../policies/access.js'
import { localDay, shift, loads } from './scoring.js'
import { assessments, monitoring } from './risk.js'
import { pending } from './intelligence.js'
import { sendNotice, digests } from './notifications.js'
import { run } from './automations.js'

export async function scan(ctx) {
  const { db, tenant } = ctx,
    today = localDay(tenant.timezone)
  const projects = await db.projects.list(
    monitoring,
    'memberIds visibility dueDate milestones managerId status',
  )
  const byId = new Map(projects.map((p) => [p._id, p]))
  const people = await db.members.list({ status: 'active' })
  const active = new Map(people.map((m) => [m.userId, m]))
  const { features } = await entitlement(db)
  const tasks = await pending(db, projects)
  const canSee = (p, id) => p.visibility === 'Workspace' || p.memberIds.includes(id)
  for (const t of tasks) {
    const p = byId.get(t.projectId)
    if (!t.dueDate) continue
    if (t.dueDate < today) await run(ctx, 'overdue', p, t, t._id + ':' + t.dueDate)
    if (!active.has(t.assigneeId) || !canSee(p, t.assigneeId)) continue
    const late = t.dueDate < today,
      critical = late && t.priority === 'Urgent'
    if (t.dueDate <= shift(today, 1)) {
      const type = critical ? 'urgent' : late ? 'overdue' : 'deadline'
      await sendNotice(
        ctx,
        {
          userId: t.assigneeId,
          type,
          priority: critical ? 'Critical' : 'Important',
          title: '#' + t.taskNumber + (late ? ' overdue' : ' due') + ' · ' + t.dueDate,
          projectId: p._id,
          resourceType: 'task',
          resourceId: t._id,
          deduplicationKey: type + ':' + t._id + ':' + t.dueDate,
        },
        active.get(t.assigneeId),
      )
    }
  }
  if (!features.includes('Risk detection')) return []
  const visibleTasks = tasks.filter(
    (t) => t.assigneeId && canSee(byId.get(t.projectId), t.assigneeId),
  )
  for (const row of loads(people, visibleTasks, today).rows)
    if (row.status === 'Overloaded')
      await sendNotice(
        ctx,
        {
          userId: row.userId,
          type: 'overload',
          priority: 'Important',
          title: 'Your weekly workload exceeds capacity',
          deduplicationKey: 'overload:' + today,
        },
        active.get(row.userId),
      )
  const rows = await assessments(db, projects, tenant.timezone, people, tasks)
  const previous = new Map((await db.risks.list({})).map((row) => [row.projectId, row]))
  await db.risks.remove({ projectId: { $nin: [...byId.keys()] } })
  for (const row of rows) {
    const p = byId.get(row.projectId),
      old = previous.get(p._id)
    await db.risks.update({ projectId: p._id }, row, true)
    await run(ctx, 'risk', p, null, p._id + ':' + row.evaluatedAt.getTime(), row, 0, old)
    if (row.riskScore < 60 || old?.riskLevel === row.riskLevel) continue
    for (const m of people)
      if (permissions(m.role).includes('risks.read') && canSee(p, m.userId))
        await sendNotice(
          ctx,
          {
            userId: m.userId,
            type: 'risk',
            priority: row.riskScore >= 80 ? 'Critical' : 'Important',
            title: row.riskLevel + ' delivery risk',
            message: row.explanation + ' · ' + row.recommendations.join(' '),
            projectId: p._id,
            resourceType: 'project',
            resourceId: p._id,
            deduplicationKey: 'risk:' + p._id + ':' + row.evaluatedAt.getTime(),
          },
          m,
        )
  }
  return rows
}
export async function refreshTenant(id) {
  return transaction(async () => {
    const tenant = await Tenant.findOneAndUpdate(
      { _id: id, status: 'active' },
      { $inc: { revision: 1 } },
      { returnDocument: 'after' },
    ).lean()
    if (tenant) return scan({ db: repository(id), tenant })
  })
}
export function startJobs() {
  const timers = new Map()
  let running = false,
    stopped = false
  async function refresh(id) {
    try {
      await refreshTenant(id)
    } catch (error) {
      log.error({ type: error.name }, 'Workspace assessment failed')
    }
  }
  async function tick() {
    if (running || stopped) return
    running = true
    try {
      for await (const tenant of Tenant.find({ status: 'active' }, 'name timezone slug')
        .lean()
        .cursor()) {
        if (stopped) break
        await refresh(tenant._id)
        try {
          await digests({ db: repository(tenant._id), tenant })
        } catch (error) {
          log.error({ type: error.name }, 'Digest failed')
        }
      }
    } catch (error) {
      log.error({ type: error.name }, 'Workspace scan failed')
    } finally {
      running = false
    }
  }
  const interval = setInterval(tick, 300000)
  tick()
  return {
    schedule(id) {
      if (stopped || timers.has(id)) return
      timers.set(
        id,
        setTimeout(() => {
          timers.delete(id)
          refresh(id)
        }, 1200),
      )
    },
    stop() {
      stopped = true
      clearInterval(interval)
      for (const timer of timers.values()) clearTimeout(timer)
    },
  }
}
