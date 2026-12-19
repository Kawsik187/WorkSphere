import { projects } from './projects.js'
import { members } from './tenants.js'
import { visibleProjects } from '../policies/access.js'
export async function search(ctx, id, { q, page }) {
  const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
  const visible = await projects(ctx, 'name'),
    people = await members(ctx)
  const hits = [
    ...visible
      .filter((p) => regex.test(p.name))
      .map((p) => ({ id: p._id, type: 'Project', name: p.name })),
    ...people
      .filter((p) => regex.test(p.name))
      .map((p) => ({ id: p._id, type: 'Member', name: p.name })),
  ]
  const skip = (page - 1) * 20
  const filter = {
    projectId: { $in: visible.map((p) => p._id) },
    $or: [
      { title: regex },
      ...(/^#?\d{1,9}$/.test(q) ? [{ taskNumber: Number(q.replace('#', '')) }] : []),
    ],
  }
  const tasks = await ctx.db.tasks.aggregate(filter, [
    { $sort: { taskNumber: 1 } },
    { $skip: Math.max(0, skip - hits.length) },
    { $limit: 21 },
    { $project: { title: 1, taskNumber: 1 } },
  ])
  const results = [
    ...hits.slice(skip),
    ...tasks.map((t) => ({ id: t._id, type: 'Task', name: '#' + t.taskNumber + ' · ' + t.title })),
  ]
  return { results: results.slice(0, 20), more: results.length > 20 }
}
export async function calendar(ctx, id, { from, to }) {
  const filter = { $gte: from, $lte: to }
  const visible = await ctx.db.projects.list(
    { ...visibleProjects(ctx.user._id), status: { $ne: 'Archived' } },
    'name dueDate milestones status',
  )
  const rows = await ctx.db.tasks.list(
    { projectId: { $in: visible.map((p) => p._id) }, dueDate: filter },
    'projectId title dueDate assigneeId status',
    { limit: 5000, sort: { dueDate: 1 } },
  )
  const events = rows.map((t) => ({
    type: 'Task',
    date: t.dueDate,
    name: t.title,
    id: t._id,
    projectId: t.projectId,
    assigneeId: t.assigneeId,
    done: t.status === 'Completed',
  }))
  for (const p of visible) {
    if (p.dueDate >= from && p.dueDate <= to)
      events.push({
        type: 'Project',
        date: p.dueDate,
        name: p.name,
        projectId: p._id,
        done: p.status === 'Completed',
      })
    for (const m of p.milestones)
      if (m.date >= from && m.date <= to)
        events.push({
          type: 'Milestone',
          name: m.name,
          projectId: p._id,
          date: m.date,
          done: m.done,
        })
  }
  return events
}
export async function mentions(ctx) {
  const visible = await projects(ctx, '_id')
  const rows = await ctx.db.notifications.list(
    {
      userId: ctx.user._id,
      type: 'mention',
      $or: [{ deliverAt: null }, { deliverAt: { $lte: new Date() } }],
      projectId: { $in: visible.map((p) => p._id) },
    },
    'resourceId title isRead createdAt',
    { limit: 50, sort: { createdAt: -1 } },
  )
  return rows
}
export async function markRead(ctx, data, id) {
  const visible = await projects(ctx, '_id')
  await ctx.db.notifications.update(
    {
      _id: id,
      userId: ctx.user._id,
      type: 'mention',
      projectId: { $in: visible.map((p) => p._id) },
      $or: [{ deliverAt: null }, { deliverAt: { $lte: new Date() } }],
    },
    { isRead: true, readAt: new Date() },
  )
}
