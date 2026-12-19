import { sendNotice } from './notifications.js'
import { Tenant } from '../models/index.js'
import { run } from './automations.js'
import { project, projects, checkDates } from './projects.js'
import { audit, missing, conflict } from './tenants.js'
import { reject } from '../utils/http.js'
import { requirePermission } from '../policies/access.js'

const publicFields = '-tenantId'
export async function activity(ctx, projectId, action, summary, taskId) {
  ctx.event = { action, projectId }
  await ctx.db.activity.create({ userId: ctx.user._id, projectId, taskId, action, summary })
}
export async function timeline(ctx, id) {
  await project(ctx, id)
  return ctx.db.activity.list({ projectId: id }, publicFields, {
    limit: 100,
    sort: { createdAt: -1 },
  })
}
export async function listTasks(ctx, id, { after = 0 } = {}) {
  const projectId = id
    ? (await project(ctx, id))._id
    : { $in: (await projects(ctx, '_id')).map((p) => p._id) }
  return ctx.db.tasks.list({ projectId, taskNumber: { $gt: after } }, publicFields, {
    limit: 500,
    sort: { taskNumber: 1 },
  })
}
export async function task(ctx, id) {
  const item = await ctx.db.tasks.one({ _id: id }, publicFields)
  if (!item) missing()
  const parent = await project(ctx, item.projectId)
  return { item, parent }
}
export function editable(parent) {
  if (parent.status === 'Archived') conflict('Restore the project before editing it.')
}
export async function getTask(ctx, id) {
  return (await task(ctx, id)).item
}
function checkVersion(item, version) {
  if (item.version !== version)
    conflict('This task changed. Reload the latest version before saving.')
}
async function checkLinks(db, row) {
  const links = [...new Set([row.parentTaskId, ...(row.dependencyIds || [])].filter(Boolean))]
  if (!links.length) return
  const seen = new Set()
  let batch = links
  while (batch.length) {
    if (batch.includes(row._id)) reject(400, 'This would create a circular dependency.')
    const rows = await db.tasks.list(
      { _id: { $in: batch }, projectId: row.projectId },
      'parentTaskId dependencyIds',
      { limit: 5000 },
    )
    if (rows.length !== batch.length) reject(400, 'Choose tasks in the same project.')
    batch.forEach((id) => seen.add(id))
    batch = [
      ...new Set(
        rows
          .flatMap((t) => [t.parentTaskId, ...t.dependencyIds])
          .filter((id) => id && !seen.has(id)),
      ),
    ]
  }
}
async function validate(ctx, parent, row) {
  checkDates(row)
  if (
    row.assigneeId &&
    (!parent.memberIds.includes(row.assigneeId) ||
      !(await ctx.db.members.one({ userId: row.assigneeId, status: 'active' })))
  )
    reject(400, 'Select an active project team member.')
  await checkLinks(ctx.db, row)
}
async function appendPosition(ctx, projectId, status) {
  const [tail] = await ctx.db.tasks.list({ projectId, status }, 'position', {
    sort: { position: -1 },
    limit: 1,
  })
  return (tail?.position ?? -1) + 1
}
async function transitions(ctx, parent, saved, before) {
  const key = saved._id + ':' + saved.version
  if (!before) await run(ctx, 'created', parent, saved, key)
  if (saved.assigneeId && saved.assigneeId !== before?.assigneeId) {
    await sendNotice(ctx, {
      userId: saved.assigneeId,
      projectId: parent._id,
      resourceType: 'task',
      resourceId: saved._id,
      type: 'assignment',
      priority: 'Important',
      title: 'Assigned to you · #' + saved.taskNumber,
      deduplicationKey: 'assignment:' + key,
    })
    await run(ctx, 'assigned', parent, saved, key)
  }
  if (before && saved.status !== before.status) {
    for (const userId of parent.memberIds.filter((id) => id !== ctx.user._id)) {
      await sendNotice(ctx, {
        userId,
        projectId: parent._id,
        resourceType: 'project',
        resourceId: parent._id,
        type: 'summary',
        priority: 'General',
        title: 'Task status updates',
        deduplicationKey: 'summary:' + parent._id + ':' + new Date().toISOString().slice(0, 10),
      })
    }
    await run(ctx, 'status', parent, saved, key)
  }
}
export async function create(ctx, data, id) {
  const projectId = id || data.projectId
  const parent = await project(ctx, projectId)
  editable(parent)
  const row = { status: 'To Do', priority: 'Medium', ...data, projectId, reporterId: ctx.user._id }
  await validate(ctx, parent, row)
  const tenant = await Tenant.findOneAndUpdate(
    { _id: ctx.tenant._id },
    { $inc: { counter: 1 } },
    { returnDocument: 'after' },
  )
  row.taskNumber = tenant.counter
  row.position = await appendPosition(ctx, projectId, row.status)
  if (row.status === 'Completed') row.completedAt = new Date()
  const saved = await ctx.db.tasks.create(row)
  await activity(
    ctx,
    projectId,
    'task.created',
    'Created #' + saved.taskNumber + ' · ' + saved.title,
    saved._id,
  )
  if (saved.assigneeId)
    await audit(ctx, 'task.assigned', 'task', saved._id, { assigneeId: saved.assigneeId })
  await transitions(ctx, parent, saved)
  return getTask(ctx, saved._id)
}
async function orderedPosition(ctx, item, status, beforeId) {
  if (!beforeId) return appendPosition(ctx, item.projectId, status)
  const filter = { projectId: item.projectId, status, _id: { $ne: item._id } }
  const next = await ctx.db.tasks.one({ ...filter, _id: beforeId }, 'position')
  if (!next) conflict('The destination changed. Refresh the board.')
  const [previous] = await ctx.db.tasks.list(
    { ...filter, position: { $lt: next.position } },
    'position',
    { limit: 1, sort: { position: -1 } },
  )
  if (!previous) return next.position - 1
  const value = (previous.position + next.position) / 2
  if (value > previous.position && value < next.position) return value
  // Rebalance only if repeatedly bisecting has exhausted floating-point precision.
  const rows = await ctx.db.tasks.list(filter, 'position', { limit: 5000, sort: { position: 1 } })
  if (rows.length !== (await ctx.db.tasks.count(filter))) conflict('Column too large to reorder.')
  for (const [i, t] of rows.entries())
    await ctx.db.tasks.update({ _id: t._id }, { position: i * 2 })
  return rows.findIndex((t) => t._id === beforeId) * 2 - 1
}
export async function edit(ctx, { version, beforeId, ...data }, id, moving = false) {
  const { item, parent } = await task(ctx, id)
  editable(parent)
  if (ctx.member.role === 'Employee') {
    if (
      item.assigneeId !== ctx.user._id ||
      Object.keys(data).some((k) => !['status', 'actualHours', 'remainingHours'].includes(k))
    )
      reject(403, 'You may only update status and hours on your assigned tasks.')
  } else requirePermission(ctx.member, 'tasks.manage')
  checkVersion(item, version)
  await validate(ctx, parent, { ...item, ...data })
  if (moving || (data.status && data.status !== item.status)) {
    data.position = await orderedPosition(ctx, item, data.status, beforeId)
    if (data.status !== item.status)
      data.completedAt = data.status === 'Completed' ? new Date() : null
  }
  const saved = await ctx.db.tasks.update(
    { _id: id, version },
    { $set: data, $inc: { version: 1 } },
  )
  if (!saved) conflict('This task was edited in another session.')
  if (saved.assigneeId !== item.assigneeId) {
    await audit(ctx, 'task.assigned', 'task', id, { assigneeId: saved.assigneeId })
    await activity(
      ctx,
      item.projectId,
      'task.assigned',
      '#' + item.taskNumber + (saved.assigneeId ? ' · Changed assignee' : ' · Unassigned'),
      id,
    )
  }
  await activity(
    ctx,
    item.projectId,
    moving ? 'task.moved' : 'task.updated',
    '#' +
      item.taskNumber +
      ' · ' +
      (data.status && item.status !== data.status
        ? item.status + ' → ' + data.status
        : moving
          ? 'Reordered'
          : saved.title),
    id,
  )
  await transitions(ctx, parent, saved, item)
  return getTask(ctx, id)
}
export async function remove(ctx, { version }, id) {
  const { item, parent } = await task(ctx, id)
  editable(parent)
  checkVersion(item, version)
  if (await ctx.db.tasks.one({ $or: [{ parentTaskId: id }, { dependencyIds: id }] }))
    conflict('Remove links and subtasks before deleting this task.')
  if (await ctx.db.attachments.count({ taskId: id })) conflict('Remove the attached files first.')
  await ctx.db.comments.remove({ taskId: id })
  await ctx.db.notifications.remove({ resourceId: id })
  await ctx.db.tasks.remove({ _id: id, version })
  await activity(
    ctx,
    item.projectId,
    'task.deleted',
    'Deleted #' + item.taskNumber + ' · ' + item.title,
    id,
  )
  await audit(ctx, 'task.deleted', 'task', id)
}
export async function comments(ctx, id) {
  await task(ctx, id)
  return ctx.db.comments.list({ taskId: id }, publicFields, { sort: { createdAt: -1 }, limit: 200 })
}
export async function comment(ctx, data, id) {
  const { item, parent } = await task(ctx, id)
  editable(parent)
  const mentions = [...new Set(data.mentions)]
  if (mentions.length) {
    const filter = { status: 'active', userId: { $in: mentions } }
    if (
      (parent.visibility === 'Private' &&
        mentions.some((uid) => !parent.memberIds.includes(uid))) ||
      (await ctx.db.members.count(filter)) !== mentions.length
    )
      reject(400, 'Only mention members who can access this project.')
  }
  const row = await ctx.db.comments.create({
    taskId: id,
    authorId: ctx.user._id,
    content: data.content,
    mentions,
  })
  await ctx.db.tasks.update({ _id: id }, { $inc: { commentCount: 1 } })
  for (const userId of mentions)
    await sendNotice(ctx, {
      userId,
      projectId: item.projectId,
      resourceType: 'task',
      resourceId: id,
      type: 'mention',
      priority: 'Important',
      title: 'You were mentioned on #' + item.taskNumber,
      deduplicationKey: 'mention:' + row._id,
    })
  await activity(ctx, item.projectId, 'comment.created', 'Commented on #' + item.taskNumber, id)
  return { _id: row._id, content: row.content, mentions }
}
