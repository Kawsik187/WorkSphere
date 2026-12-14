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
  input.empty.parse(req.query)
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
  ok(res, await members.accept(req.auth.user, slug.parse(req.params.slug), token))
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
        ? await handle(ctx, id)
        : await work.mutate(ctx, permission, (current) => handle(current, data, id))
    ok(res, result, 'OK', body === 'project' ? 201 : 200)
  })
}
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
endpoint('get', '/projects/:id/tasks', 'projects.read', null, projects.starterTasks)
endpoint('post', '/projects', 'projects.manage', 'project', projects.createProject)
endpoint('patch', '/projects/:id/access', 'projects.manage', 'access', projects.access)
