import { visibleProjects } from '../policies/access.js'

import { missing } from './tenants.js'
import { pending } from './intelligence.js'
import { localDay, loads, shift } from './scoring.js'

export const weights = { Pressure: 35, Overdue: 25, Blocked: 20, Priority: 10, Stale: 10 }
export const riskLevel = (n) =>
  n >= 80 ? 'Critical' : n >= 60 ? 'High' : n >= 30 ? 'Medium' : 'Low'
export const monitoring = { status: { $nin: ['Completed', 'Archived'] } }
export function assess(p, tasks, people, today, zone, config = weights, otherWork = []) {
  const open = tasks.filter((t) => t.status !== 'Completed')
  const ids = new Set(open.map((t) => t._id))
  const blocked = open.filter((t) => t.dependencyIds?.some((id) => ids.has(id)))
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today)
  const urgent = open.filter((t) => ['Urgent', 'High'].includes(t.priority))
  const staleBefore = shift(today, -7)
  const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: zone })
  const stale = open.filter(
    (t) => t.updatedAt && dateFormat.format(new Date(t.updatedAt)) <= staleBefore,
  )
  const days = p.dueDate
    ? Math.max(0, 1 + (Date.parse(p.dueDate) - Date.parse(today)) / 86400000)
    : 7
  const team = people.filter((m) => p.memberIds.includes(m.userId))
  const available = loads(team, otherWork, today, p.dueDate || shift(today, 6)).rows
  const capacity = Number(available.reduce((sum, m) => sum + m.free, 0).toFixed(2))
  const hours = Number(
    open.reduce((s, t) => s + (t.remainingHours ?? t.estimatedHours ?? 0), 0).toFixed(2),
  )
  const unknown = open.filter((t) => (t.remainingHours ?? t.estimatedHours) == null).length
  const missed = (p.milestones || []).filter((m) => !m.done && m.date < today).length
  const ratio = (list) => (open.length ? Math.round((100 * list.length) / open.length) : 0)
  const pressure =
    !days || missed
      ? 100
      : !open.length || (!hours && !unknown)
        ? 0
        : !capacity
          ? 100
          : Math.min(100, Math.round((100 * hours) / capacity))
  const components = {
    Pressure: Math.max(pressure, unknown ? 50 : 0),
    Overdue: ratio(overdue),
    Blocked: ratio(blocked),
    Priority: ratio(urgent),
    Stale: ratio(stale),
  }
  const riskScore = Math.round(
    Object.entries(components).reduce((n, [k, v]) => n + config[k] * v, 0) /
      Object.values(config).reduce((a, b) => a + b, 0),
  )
  const factors = [],
    recommendations = [],
    warnings = []
  if (available.some((m) => m.unknown))
    warnings.push('Other workspace tasks have missing estimates. Capacity is an upper bound.')
  if (!p.dueDate)
    warnings.push('No project deadline. Comparing all remaining work with seven days of capacity.')
  if (unknown)
    warnings.push(
      unknown + ' missing estimates. Hours are a lower bound and pressure is at least 50%.',
    )
  if (!days) factors.push('Project deadline passed')
  if (missed) factors.push(missed + ' missed milestones')
  if (hours > capacity) factors.push(hours + ' h remaining exceeds ' + capacity + ' h capacity')
  else if (pressure >= 85 && days && !missed) factors.push('Limited capacity before delivery')
  if (!days || missed || hours > capacity)
    recommendations.push('Review the deadline and redistribute work to available members.')
  for (const [count, reason, action] of [
    [overdue.length, 'overdue', 'Review overdue tasks with their assignees.'],
    [blocked.length, 'waiting on dependencies', 'Resolve blocking dependencies first.'],
    [urgent.length, 'high or urgent tasks open', 'Prioritize critical incomplete tasks.'],
    [stale.length, 'unchanged for seven days', 'Check progress on stale tasks.'],
    [unknown, 'missing estimates', 'Review remaining effort estimates.'],
  ]) {
    if (count) {
      factors.push(count + ' ' + reason)
      recommendations.push(action)
    }
  }
  const keys = (arr) => arr.map((t) => t._id)
  return {
    projectId: p._id,
    riskScore,
    riskLevel: riskLevel(riskScore),
    components,
    days,
    hours,
    capacity,
    unknown,
    factors,
    recommendations,
    warnings,
    explanation: factors.join(' · ') || 'No immediate warning signs.',
    overdue: keys(overdue),
    blocked: keys(blocked),
    urgent: keys(urgent),
  }
}
export async function assessments(db, projects, zone, people, tasks) {
  const today = localDay(zone)
  const team = people || (await db.members.list({ status: 'active' }, 'userId weeklyCapacityHours'))
  const grouped = new Map(projects.map((p) => [p._id, []]))
  // Never include commitments from another private project in shared risk.
  const work = tasks || (await pending(db, projects))
  const shared = new Set(projects.filter((p) => p.visibility === 'Workspace').map((p) => p._id))
  const commitments = work.filter((t) => shared.has(t.projectId))
  for (const t of work) grouped.get(t.projectId)?.push(t)
  return projects
    .map((p) => ({
      ...assess(
        p,
        grouped.get(p._id),
        team,
        today,
        zone,
        weights,
        commitments.filter((t) => t.projectId !== p._id),
      ),
      evaluatedAt: new Date(),
    }))
    .sort((a, b) => b.riskScore - a.riskScore)
}
export async function risks(ctx, id) {
  const projects = await ctx.db.projects.list(
    { ...monitoring, ...visibleProjects(ctx.user._id) },
    'memberIds dueDate milestones visibility',
  )
  if (id && !projects.some((p) => p._id === id)) missing()
  const rows = await assessments(ctx.db, projects, ctx.tenant.timezone)
  return id ? rows.find((r) => r.projectId === id) : rows
}
