import { entitlement } from './entitlements.js'
import { visibleProjects, permissions } from '../policies/access.js'
import { members, missing } from './tenants.js'
import { reject } from '../utils/http.js'

const shift = (date, days) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10)
const percent = (n, total) => (total ? Math.round((100 * n) / total) : null)
const local = (field, timezone) => ({
  $dateToString: { date: '$' + field, format: '%Y-%m-%d', timezone },
})
function windowFor(timezone, { days = 30, from, to }) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(new Date())
  return { today, timezone, from: from || shift(today, 1 - Number(days)), to: to || today }
}
// Bound the indexed UTC scan first, then apply exact local days, including DST changes.
function series(collection, query, field, { from, to, timezone }, eventsPage) {
  return collection.aggregate(
    {
      ...query,
      [field]: {
        $gte: new Date(Date.parse(from) - 86400000),
        $lt: new Date(Date.parse(to) + 2 * 86400000),
      },
    },
    [
      {
        $match: {
          $expr: {
            $and: [
              { $gte: [local(field, timezone), from] },
              { $lte: [local(field, timezone), to] },
            ],
          },
        },
      },
      ...(eventsPage
        ? [
            { $sort: { createdAt: -1, _id: -1 } },
            { $skip: (eventsPage - 1) * 8 },
            { $limit: 9 },
            {
              $project: { userId: 1, projectId: 1, taskId: 1, action: 1, summary: 1, createdAt: 1 },
            },
          ]
        : [{ $group: { _id: local(field, timezone), count: { $sum: 1 } } }]),
    ],
  )
}
function timeline({ from, to }, groups) {
  const daily = [],
    weeks = new Map()
  const maps = Object.entries(groups).map(([key, rows]) => [
    key,
    new Map(rows.map((r) => [r._id, r.count])),
  ])
  for (let i = 0; i < 366; i++) {
    const date = shift(from, i)
    if (Date.parse(from) + i * 86400000 > Date.parse(to)) break
    const monday = shift(date, -((new Date(date).getUTCDay() + 6) % 7))
    const week = weeks.get(monday) || { date }
    const day = { date }
    for (const [key, map] of maps) {
      day[key] = map.get(date) || 0
      week[key] = (week[key] || 0) + day[key]
    }
    daily.push(day)
    weeks.set(monday, week)
  }
  return { daily, weekly: [...weeks.values()] }
}
const open = { $ne: 'Completed' }
const metrics = () => ({
  total: 0,
  completed: 0,
  overdue: 0,
  estimated: 0,
  actual: 0,
  missingEstimate: 0,
  missingActual: 0,
})
function summarize(projects, groups, risks, today) {
  const riskLevels = new Map((risks || []).map((r) => [r.projectId, r.riskLevel]))
  const byId = new Map(
    projects.map(({ _id, name, color, status, dueDate, milestones }) => [
      _id,
      {
        id: _id,
        name,
        color,
        status,
        dueDate,
        ...metrics(),
        ...(risks && {
          risk: riskLevels.get(_id) || 'Unassessed',
          lateMilestones: milestones.filter((m) => !m.done && m.date < today).length,
        }),
      },
    ]),
  )
  const totals = metrics(),
    statuses = {}
  for (const {
    _id: { project, status },
    ...row
  } of groups) {
    statuses[status] = (statuses[status] || 0) + row.total
    row.completed = status === 'Completed' ? row.total : 0
    for (const key of Object.keys(totals)) {
      totals[key] += row[key]
      byId.get(project)[key] += row[key]
    }
  }
  for (const row of [totals, ...byId.values()]) {
    row.rate = percent(row.completed, row.total)
    row.open = row.total - row.completed
  }
  totals.projects = projects.length
  totals.active = projects.filter((p) => p.status === 'Active').length
  totals.projectRate = percent(
    projects.filter((p) => p.status === 'Completed').length,
    projects.length,
  )
  return { totals, statuses, progress: [...byId.values()] }
}
const unknown = (field) => ({
  $sum: { $cond: [{ $eq: [{ $ifNull: [field, null] }, null] }, 1, 0] },
})
function workload(people, rows) {
  const remaining = new Map(rows.map((r) => [r._id, r]))
  const data = people.map(({ userId, name, weeklyCapacityHours }) => {
    const row = remaining.get(userId)
    remaining.delete(userId)
    return {
      id: userId,
      name,
      capacity: weeklyCapacityHours,
      count: row?.count || 0,
      hours: row?.hours || 0,
      unknown: row?.unknown || 0,
    }
  })
  for (const { _id, count, hours, unknown } of remaining.values())
    data.push({ name: _id ? 'Former member' : 'Unassigned', count, hours, unknown })
  return data
}
async function build(ctx, filters, report) {
  const { user, member, tenant, db } = ctx
  const team = permissions(member.role).includes('analytics.read')
  if (!team && filters.memberId && filters.memberId !== user._id)
    reject(403, 'Personal dashboard only.')
  const state = await entitlement(db)
  const advanced = team && state.features.includes('Advanced analytics')
  const person = team ? filters.memberId : user._id
  const range = windowFor(tenant.timezone, filters)
  const { today, from, to, timezone } = range
  const [projects, people] = await Promise.all([
    db.projects.list(
      {
        ...visibleProjects(user._id),
        status: { $ne: 'Archived' },
        ...(filters.projectId && { _id: filters.projectId }),
      },
      'name color status dueDate milestones',
      { sort: { updatedAt: -1, _id: 1 } },
    ),
    team ? members(ctx) : [],
  ])
  if (
    (filters.projectId && !projects.length) ||
    (team && person && !people.some((p) => p.userId === person))
  )
    missing()
  const scope = { projectId: { $in: projects.map((p) => p._id) } }
  const tasks = { ...scope, ...(person && { assigneeId: person }) }
  const events = { ...scope, ...(person && { userId: person }) }
  const inRange = (field) => ({
    $and: [{ $gte: [local(field, timezone), from] }, { $lte: [local(field, timezone), to] }],
  })
  const cohort = report
    ? {
        ...tasks,
        $or: [
          { dueDate: { $gte: from, $lte: to } },
          { $expr: { $or: [inRange('createdAt'), inRange('completedAt')] } },
        ],
      }
    : tasks
  const late = {
    $and: [
      { $ne: ['$status', 'Completed'] },
      { $gt: ['$dueDate', ''] },
      { $lt: ['$dueDate', today] },
    ],
  }
  const hours = { $ifNull: ['$remainingHours', '$estimatedHours'] }
  const fields = 'projectId title dueDate priority taskNumber'
  const [
    groups,
    created,
    completed,
    lateDays,
    activity,
    items,
    loads,
    risks,
    assigned,
    upcoming,
    plan,
  ] = await Promise.all([
    db.tasks.aggregate(cohort, [
      {
        $group: {
          _id: { project: '$projectId', status: '$status' },
          total: { $sum: 1 },
          overdue: { $sum: { $cond: [late, 1, 0] } },
          estimated: { $sum: '$estimatedHours' },
          actual: { $sum: '$actualHours' },
          missingEstimate: unknown('$estimatedHours'),
          missingActual: unknown('$actualHours'),
        },
      },
    ]),
    series(db.tasks, tasks, 'createdAt', range),
    series(db.tasks, tasks, 'completedAt', range),
    db.tasks.aggregate({ ...tasks, status: open, dueDate: { $gte: from, $lte: to, $lt: today } }, [
      { $group: { _id: '$dueDate', count: { $sum: 1 } } },
    ]),
    series(db.activity, events, 'createdAt', range),
    series(db.activity, events, 'createdAt', range, filters.page),
    advanced &&
      db.tasks.aggregate({ ...cohort, status: open }, [
        {
          $group: {
            _id: { $ifNull: ['$assigneeId', null] },
            count: { $sum: 1 },
            hours: { $sum: hours },
            unknown: unknown(hours),
          },
        },
      ]),
    advanced && db.risks.list(scope, 'projectId riskLevel'),
    !report &&
      db.tasks.list({ ...scope, assigneeId: user._id, status: open }, fields, {
        sort: { updatedAt: -1 },
        limit: 5,
      }),
    !report &&
      db.tasks.list({ ...tasks, status: open, dueDate: { $gte: today } }, fields, {
        sort: { dueDate: 1, taskNumber: 1 },
        limit: 5,
      }),
    !report && member.role === 'Owner' && { plan: state.plan, status: state.status },
  ])
  const result = summarize(projects, groups, risks, today)
  if (team) {
    result.totals.members = people.length
    result.totals.employees = people.filter((p) => p.role === 'Employee').length
  }
  if (advanced) {
    result.workload = workload(
      people.filter((p) => !person || p.userId === person),
      loads,
    )
    result.riskLevels = {}
    for (const { risk } of result.progress)
      result.riskLevels[risk] = (result.riskLevels[risk] || 0) + 1
  }
  return {
    ...range,
    ...result,
    ...timeline(range, { created, completed, overdue: lateDays, activity }),
    activity: items.slice(0, 8),
    more: items.length > 8,
    ...(!report && { assigned, upcoming, ...(plan && { plan }) }),
  }
}
export const dashboard = (ctx, id, filters) => build(ctx, filters, false)
export const analytics = (ctx, id, filters) => build(ctx, filters, true)

function cell(value) {
  const s = String(value ?? '')
  return '"' + (/^\s*[=+@-]|^[\t\r\n]/u.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
}
export function csv(data) {
  const rows = [
    ['From', data.from, 'To', data.to, 'Timezone', data.timezone],
    ['Tasks', data.totals.total, 'Completion %', data.totals.rate, 'Overdue', data.totals.overdue],
    [
      'Project',
      'Status',
      'Tasks',
      'Completed',
      'Completion %',
      'Open',
      'Overdue',
      'Estimated hours',
      'Recorded hours',
      'Missing estimates',
      'Missing actuals',
      'Risk',
    ],
    ...data.progress.map((p) => [
      p.name,
      p.status,
      p.total,
      p.completed,
      p.rate,
      p.open,
      p.overdue,
      p.estimated,
      p.actual,
      p.missingEstimate,
      p.missingActual,
      p.risk,
    ]),
    [],
    ['Status', 'Tasks'],
    ...Object.entries(data.statuses),
    [],
    ['Assignee', 'Open', 'Known hours', 'Unknown effort'],
    ...data.workload.map((p) => [p.name, p.count, p.hours, p.unknown]),
    [],
    ['Day', 'Created', 'Completed', 'Still overdue by due date', 'Activity'],
    ...data.daily.map((d) => [d.date, d.created, d.completed, d.overdue, d.activity]),
    [],
    ['Week from', 'Created', 'Completed', 'Still overdue by due date', 'Activity'],
    ...data.weekly.map((d) => [d.date, d.created, d.completed, d.overdue, d.activity]),
  ]
  return rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
