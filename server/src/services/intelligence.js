import { visibleProjects, permissions } from '../policies/access.js'
import { members, missing } from './tenants.js'
import { project } from './projects.js'
import { editable, task } from './tasks.js'
import { loads, localDay, rank, shift } from './scoring.js'

const active = { status: { $ne: 'Archived' } }
async function visible(ctx) {
  return ctx.db.projects.list(
    { ...active, ...visibleProjects(ctx.user._id) },
    'name memberIds status dueDate milestones createdAt',
  )
}
export async function pending(db, projects, filter = {}) {
  return db.tasks.aggregate(
    { projectId: { $in: projects.map((p) => p._id) }, status: { $ne: 'Completed' }, ...filter },
    [
      {
        $project: {
          projectId: 1,
          assigneeId: 1,
          startDate: 1,
          dueDate: 1,
          remainingHours: 1,
          estimatedHours: 1,
          dependencyIds: 1,
          priority: 1,
          updatedAt: 1,
          taskNumber: 1,
          status: 1,
          version: 1,
          tags: 1,
        },
      },
    ],
  )
}
export async function recommend(ctx, id, draft) {
  const { parent, item } = id
    ? await task(ctx, id)
    : { parent: await project(ctx, draft.projectId), item: {} }
  editable(parent)
  if (draft && draft.projectId !== parent._id) missing()
  const team = (await members(ctx)).filter((m) => parent.memberIds.includes(m.userId) && m.name)
  const tasks = await pending(ctx.db, await visible(ctx), {
    assigneeId: { $in: team.map((m) => m.userId) },
  })
  return rank(team, tasks, { ...item, ...draft }, localDay(ctx.tenant.timezone))
}
export async function workload(ctx, id, { period, projectId, department }) {
  const team = permissions(ctx.member.role).includes('workload.team')
  let people = team
    ? await members(ctx)
    : [{ ...ctx.member, name: ctx.user.name, avatar: ctx.user.avatar }]
  if (department) people = people.filter((p) => p.department === department)
  const projects = projectId ? [await project(ctx, projectId)] : await visible(ctx)
  if (projectId) {
    editable(projects[0])
    people = people.filter((p) => projects[0].memberIds.includes(p.userId))
  }
  const tasks = await pending(ctx.db, projects, team ? {} : { assigneeId: ctx.user._id })
  const today = localDay(ctx.tenant.timezone)
  const result = loads(people, tasks, today, shift(today, period === 'month' ? 29 : 6))
  if (team) {
    result.unassigned = tasks
      .filter((t) => !t.assigneeId && (!t.startDate || t.startDate <= result.through))
      .map((t) => t._id)
    const parents = new Map(projects.map((p) => [p._id, p]))
    const spare = new Map(result.rows.map((r) => [r.userId, r.free]))
    const byId = new Map(tasks.map((t) => [t._id, t]))
    for (const row of result.rows.filter((r) => r.status === 'Overloaded')) {
      const candidates = result.rows
        .filter((r) => r.userId !== row.userId && !r.unknown && r.free > 0)
        .sort((a, b) => b.free - a.free)
      row.suggestions = []
      for (const id of row.taskIds) {
        const task = byId.get(id),
          hours = task.remainingHours ?? task.estimatedHours
        const parent = parents.get(task.projectId)
        const target = candidates.find(
          (r) => parent.memberIds.includes(r.userId) && hours > 0 && hours <= spare.get(r.userId),
        )
        if (target) {
          spare.set(target.userId, spare.get(target.userId) - hours)
          row.suggestions.push({ id, name: target.name, hours })
        }
        if (row.suggestions.length === 3) break
      }
    }
  }
  return result
}
