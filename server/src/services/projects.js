import { Tenant } from '../models/index.js'
import { visibleProjects } from '../policies/access.js'
import { audit, capacity, conflict, missing } from './tenants.js'
import { reject } from '../utils/http.js'
const templates = {
  'Software development': ['Plan sprint', 'Implement feature', 'Review and test'],
  'Bug tracking': ['Reproduce issue', 'Apply fix', 'Verify resolution'],
  'Marketing campaign': ['Write campaign brief', 'Prepare assets', 'Schedule launch'],
  'College project': ['Research topic', 'Draft report', 'Prepare presentation'],
  'Startup operations': ['Define milestones', 'Assign responsibilities', 'Review progress'],
  'Blank project': [],
}
export const projects = (ctx) => ctx.db.projects.list(visibleProjects(ctx.user._id), '-tenantId')
export async function project(ctx, id) {
  const row = await ctx.db.projects.one({ _id: id, ...visibleProjects(ctx.user._id) }, '-tenantId')
  if (!row) missing()
  return row
}
async function checkedMembers(ctx, ids) {
  const memberIds = [...new Set([ctx.user._id, ...ids])]
  if (
    (await ctx.db.members.count({ userId: { $in: memberIds }, status: 'active' })) !==
    memberIds.length
  )
    reject(400, 'Select active workspace members.')
  return memberIds
}
export async function access(ctx, { memberIds, visibility }, id) {
  const current = await project(ctx, id)
  if (current.status === 'Archived') conflict('Restore the project before editing access.')
  const ids = await checkedMembers(ctx, [
    ...memberIds,
    ...(current.managerId ? [current.managerId] : []),
  ])
  await ctx.db.projects.update({ _id: id }, { memberIds: ids, visibility })
  await ctx.db.tasks.many(
    {
      projectId: id,
      assigneeId: { $exists: true, $ne: null, $nin: ids },
      status: { $ne: 'Completed' },
    },
    { $unset: { assigneeId: 1 }, $inc: { version: 1 } },
  )
  await audit(ctx, 'project.access', 'project', id)
  return project(ctx, id)
}
export async function progress(ctx, { step }) {
  const current = ctx.tenant.settings?.step || 4
  if (step > current + 1) conflict('Complete the current step first.')
  if (step > current) await Tenant.updateOne({ _id: ctx.tenant._id }, { 'settings.step': step })
  return { step: Math.max(current, step) }
}
export async function createProject(ctx, { template, ...data }) {
  const { db, user, tenant } = ctx
  const { count, limit } = await capacity(db, 'projects')
  if (count >= limit) conflict('Active project limit reached.')
  checkDates(data)
  if (data.managerId) await checkManager(ctx, data.managerId)
  const memberIds = await checkedMembers(ctx, [...data.memberIds, data.managerId || user._id])
  const titles = templates[template]
  const updated = await Tenant.findOneAndUpdate(
    { _id: tenant._id },
    { $inc: { counter: titles.length } },
    { new: true },
  )
  const row = await db.projects.create({
    ...data,
    memberIds,
    key: 'PRJ-' + updated.revision,
    managerId: data.managerId || user._id,
    createdBy: user._id,
    status: data.status || 'Planning',
    priority: data.priority || 'Medium',
    tags: [template],
  })
  for (const [i, title] of titles.entries())
    await db.tasks.create({
      projectId: row._id,
      taskNumber: updated.counter - titles.length + i + 1,
      title,
      status: 'To Do',
      priority: 'Medium',
      position: i,
      reporterId: user._id,
    })
  if (ctx.member.role === 'Owner' && tenant.settings?.step === 3) await progress(ctx, { step: 4 })
  await audit(ctx, 'project.created', 'project', row._id)
  await ctx.db.activity.create({
    projectId: row._id,
    userId: user._id,
    action: 'project.created',
    summary: 'Created ' + row.name,
  })
  return project(ctx, row._id)
}
export function checkDates(row) {
  if (row.startDate && row.dueDate && row.startDate > row.dueDate)
    reject(400, 'The deadline must be on or after the start date.')
}
async function checkManager(ctx, userId) {
  if (
    !(await ctx.db.members.one({ userId, role: { $in: ['Manager', 'Owner'] }, status: 'active' }))
  )
    reject(400, 'Choose a workspace manager or owner.')
}
export async function editProject(ctx, data, id) {
  const current = await project(ctx, id)
  checkDates({ ...current, ...data })
  if (current.status === 'Archived') {
    if (!data.status || data.status === 'Archived') conflict('Restore this project first.')
    const { count, limit } = await capacity(ctx.db, 'projects')
    if (count >= limit) conflict('Active project limit reached.')
    data.archivedAt = null
  }
  if (data.managerId) {
    await checkManager(ctx, data.managerId)
    data.memberIds = await checkedMembers(ctx, [...current.memberIds, data.managerId])
  }
  if (data.status === 'Archived') data.archivedAt = new Date()
  await ctx.db.projects.update({ _id: id }, data)
  const action =
    data.status === 'Archived'
      ? 'project.archived'
      : current.status === 'Archived'
        ? 'project.restored'
        : 'project.updated'
  await audit(ctx, action, 'project', id)
  await ctx.db.activity.create({
    projectId: id,
    userId: ctx.user._id,
    action,
    summary: action.split('.')[1] + ' · ' + (data.name || current.name),
  })
  return project(ctx, id)
}
export async function reports(ctx, id) {
  await project(ctx, id)
  const counts = await ctx.db.tasks.aggregate({ projectId: id }, [
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        estimate: { $sum: '$estimatedHours' },
        actual: { $sum: '$actualHours' },
        unestimated: {
          $sum: { $cond: [{ $eq: [{ $ifNull: ['$estimatedHours', null] }, null] }, 1, 0] },
        },
      },
    },
  ])
  const total = counts.reduce((n, c) => n + c.count, 0),
    done = counts.find((c) => c._id === 'Completed')?.count || 0
  return { counts, total, done, completion: total ? Math.round((100 * done) / total) : 0 }
}
