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
  const ids = await checkedMembers(ctx, [
    ...memberIds,
    ...(current.managerId ? [current.managerId] : []),
  ])
  await ctx.db.projects.update({ _id: id }, { memberIds: ids, visibility })
  await ctx.db.tasks.many(
    { projectId: id, assigneeId: { $nin: ids }, status: { $ne: 'Completed' } },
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
  const memberIds = await checkedMembers(ctx, data.memberIds)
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
    managerId: user._id,
    createdBy: user._id,
    status: 'Planning',
    priority: 'Medium',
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
  return project(ctx, row._id)
}
export async function starterTasks(ctx, id) {
  await project(ctx, id)
  return ctx.db.tasks.list({ projectId: id }, 'title status taskNumber')
}
