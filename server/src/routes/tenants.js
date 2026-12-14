import * as tasks from '../services/tasks.js'
import { fileRoutes } from './files.js'
import { attachments } from '../services/storage.js'
import * as discovery from '../services/discovery.js'
import { notify } from '../sockets/live.js'
import { Router } from 'express'
import { authenticated } from '../middleware/auth.js'
import { tenant, throttle } from '../middleware/tenant.js'
import * as members from '../services/members.js'
import * as projects from '../services/projects.js'
import { input, slug } from '../validators/tenants.js'
import * as work from '../services/tenants.js'
import { requirePermission } from '../policies/access.js'
import { ok, reject } from '../utils/http.js'

export const router = Router()
router.use(
  authenticated,
  throttle(180, (r) => r.auth.user._id),
)
router.use((req, res, next) => {
  if (!req.auth.user.isEmailVerified) reject(403, 'Verify your email first.', 'VERIFY_EMAIL')
  if (req.method === 'GET' && /^\/[^/]+\/(tasks|projects\/[^/]+\/tasks)\/?$/.test(req.path))
    req.paging = input.page.parse(req.query)
  else if (req.method === 'GET' && /^\/[^/]+\/(calendar|search)\/?$/.test(req.path))
    req.filters = input[req.path.split('/')[2]].parse(req.query)
  else input.empty.parse(req.query)
  next()
})
router.get('/', async (req, res) => ok(res, await work.list(req.auth.user)))
router.post(
  '/',
  throttle(10, (r) => r.auth.user._id),
  async (req, res) =>
    ok(
      res,
      await work.create(req.auth.user, input.create.parse(req.body)),
      'Workspace created',
      201,
    ),
)

router.post('/:slug/invitations/accept', async (req, res) => {
  const { token } = input.accept.parse(req.body)
  const name = slug.parse(req.params.slug)
  const result = await members.accept(req.auth.user, name, token)
  req.workspace = await work.resolve(req.auth.user, name)
  if (req.workspace) notify(req, 'membership.updated')
  ok(res, result)
})
const scoped = Router({ mergeParams: true })
router.use(
  '/:slug',
  tenant,
  throttle(900, (r) => r.workspace.tenant._id),
  scoped,
)
function endpoint(method, path, permission, body, handle) {
  scoped[method](path, async (req, res) => {
    const ctx = req.workspace
    requirePermission(ctx.member, permission)
    const data = body ? input[body].parse(req.body) : undefined
    const id = req.params.id && input.id.parse(req.params.id)
    if (body === 'transfer' || body === 'close') await members.reauthenticate(ctx, data.password)
    const result =
      method === 'get'
        ? await handle(ctx, id, req.paging || req.filters)
        : await work.mutate(ctx, permission, (current) => handle(current, data, id))
    if (method !== 'get') {
      if (ctx.event) notify(req, ctx.event.action, ctx.event.projectId)
      else if (body === 'project' || body === 'editProject')
        notify(req, 'project.updated', result._id)
      else if (
        ['role', 'transfer', 'close', 'profile', 'access', 'settings'].includes(body) ||
        path === '/members/:id'
      )
        notify(req, 'membership.updated')
    }
    ok(
      res,
      result,
      'OK',
      ['project', 'newTask', 'projectTask', 'comment'].includes(body) ? 201 : 200,
    )
  })
}
fileRoutes(scoped)
endpoint('get', '/tasks/:id/attachments', 'projects.read', null, attachments)
endpoint('get', '/calendar', 'projects.read', null, discovery.calendar)
endpoint('get', '/search', 'projects.read', null, discovery.search)
endpoint('get', '/mentions', 'comments.create', null, discovery.mentions)
endpoint('patch', '/mentions/:id', 'comments.create', 'empty', discovery.markRead)
endpoint('get', '/', 'workspace.read', null, work.detail)
endpoint('patch', '/', 'workspace.edit', 'settings', work.settings)
endpoint('get', '/members', 'members.read', null, work.members)
endpoint('patch', '/members/me', 'profile.edit', 'profile', work.profile)

const sensitive = throttle(8, (r) => r.auth.user._id)
scoped.post('/transfer', sensitive)
scoped.delete('/', sensitive)
endpoint('post', '/transfer', 'workspace.transfer', 'transfer', members.transfer)
endpoint('delete', '/', 'workspace.delete', 'close', members.close)
endpoint('patch', '/members/:id', 'members.manage', 'role', members.role)
endpoint('delete', '/members/:id', 'members.manage', 'empty', members.remove)
endpoint('get', '/invitations', 'members.manage', null, members.invitations)
endpoint('delete', '/invitations/:id', 'members.manage', 'empty', members.cancel)
for (const path of ['/invitations', '/invitations/:id/resend']) {
  scoped.post(
    path,
    throttle(20, (r) => r.auth.user._id),
    async (req, res) => {
      const ctx = req.workspace
      requirePermission(ctx.member, 'members.manage')
      const id = req.params.id && input.id.parse(req.params.id)
      const data = (id ? input.empty : input.invite).parse(req.body)
      ok(res, await members.invite(ctx, data, id), 'Invitation sent', 201)
    },
  )
}
endpoint('patch', '/onboarding', 'workspace.edit', 'progress', projects.progress)
endpoint('get', '/projects', 'projects.read', null, projects.projects)
endpoint('get', '/projects/:id', 'projects.read', null, projects.project)
endpoint('get', '/projects/:id/tasks', 'projects.read', null, tasks.listTasks)
endpoint('patch', '/projects/:id', 'projects.manage', 'editProject', projects.editProject)
endpoint('get', '/projects/:id/reports', 'analytics.read', null, projects.reports)
endpoint('get', '/projects/:id/activity', 'projects.read', null, tasks.timeline)
endpoint('post', '/projects/:id/tasks', 'tasks.manage', 'projectTask', tasks.create)
endpoint('get', '/tasks', 'projects.read', null, tasks.listTasks)
endpoint('post', '/tasks', 'tasks.manage', 'newTask', tasks.create)
endpoint('get', '/tasks/:id', 'projects.read', null, tasks.getTask)
endpoint('patch', '/tasks/:id', 'tasks.updateAssigned', 'editTask', tasks.edit)
endpoint('patch', '/tasks/:id/move', 'tasks.updateAssigned', 'move', (ctx, data, id) =>
  tasks.edit(ctx, data, id, true),
)
endpoint('delete', '/tasks/:id', 'tasks.manage', 'deleteTask', tasks.remove)
endpoint('get', '/tasks/:id/comments', 'projects.read', null, tasks.comments)
endpoint('post', '/tasks/:id/comments', 'comments.create', 'comment', tasks.comment)
endpoint('post', '/projects', 'projects.manage', 'project', projects.createProject)
endpoint('patch', '/projects/:id/access', 'projects.manage', 'access', projects.access)
