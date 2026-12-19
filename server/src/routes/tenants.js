import * as notices from '../services/notifications.js'
import * as security from '../services/audit.js'
import * as billing from '../services/billing.js'
import { feature, usage } from '../services/entitlements.js'
import { plans } from '../config/index.js'
import { risks } from '../services/risk.js'
import * as intelligence from '../services/intelligence.js'
import * as tasks from '../services/tasks.js'
import * as rules from '../services/automations.js'
import { fileRoutes } from './files.js'
import { attachments } from '../services/storage.js'
import * as reports from '../services/analytics.js'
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
  else if (req.method === 'GET' && /^\/[^/]+\/audit-logs(\.csv)?\/?$/.test(req.path))
    req.filters = security.filters.parse(req.query)
  else if (
    req.method === 'GET' &&
    /^\/[^/]+\/(calendar|search|notifications|workload|dashboard|analytics|analytics\.csv)\/?$/.test(
      req.path,
    )
  )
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
const gates = {
  '/analytics': 'Advanced analytics',
  '/workload': 'Workload',
  '/risks': 'Risk detection',
  '/projects/:id/risk': 'Risk detection',
  '/tasks/:id/recommendations': 'Recommendations',
}
function endpoint(method, path, permission, body, handle) {
  scoped[method](path, async (req, res) => {
    const ctx = req.workspace
    requirePermission(ctx.member, permission)
    if (gates[path]) await feature(ctx.db, gates[path])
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
endpoint('get', '/security/overview', 'audit.read', null, security.overview)
endpoint('get', '/audit-logs', 'audit.read', null, security.logs)
endpoint('get', '/audit-logs/:id', 'audit.read', null, security.logs)
scoped.get('/audit-logs.csv', security.exportLog)
endpoint('get', '/billing/plans', 'billing.manage', null, () => plans)
endpoint('get', '/billing/usage', 'billing.manage', null, (ctx) => usage(ctx.db))
endpoint('get', '/billing', 'billing.manage', null, billing.summary)
endpoint('post', '/billing/simulate', 'billing.manage', 'simulate', billing.simulate)
for (const action of ['checkout', 'portal']) {
  scoped.post(
    '/billing/' + action,
    throttle(10, (r) => r.auth.user._id),
    async (req, res) => {
      const ctx = req.workspace
      requirePermission(ctx.member, 'billing.manage')
      const { plan } = input[action === 'checkout' ? 'checkout' : 'empty'].parse(req.body)
      ok(res, await billing.session(ctx, plan))
    },
  )
}
endpoint('get', '/automations', 'automations.manage', null, rules.list)
endpoint('post', '/automations', 'automations.manage', 'automation', rules.save)
endpoint('patch', '/automations/:id', 'automations.manage', 'automation', rules.save)
endpoint('patch', '/automations/:id/enabled', 'automations.manage', 'enabled', rules.save)
endpoint('delete', '/automations/:id', 'automations.manage', 'empty', rules.remove)
endpoint('get', '/notifications', 'workspace.read', null, notices.inbox)
endpoint('patch', '/notifications/read-all', 'workspace.read', 'empty', notices.mark)
endpoint('patch', '/notifications/:id/read', 'workspace.read', 'empty', notices.mark)
endpoint('get', '/notifications/preferences', 'workspace.read', null, notices.settings)
endpoint('patch', '/notifications/preferences', 'profile.edit', 'preferences', notices.preferences)
endpoint('get', '/risks', 'risks.read', null, risks)
endpoint('get', '/projects/:id/risk', 'risks.read', null, risks)
endpoint('get', '/workload', 'workload.self', null, intelligence.workload)
endpoint('get', '/tasks/:id/recommendations', 'recommendations.read', null, intelligence.recommend)
scoped.post('/recommendations', async (req, res) => {
  const ctx = req.workspace
  requirePermission(ctx.member, 'recommendations.read')
  await feature(ctx.db, 'Recommendations')
  const draft = input.recommendation.parse(req.body)
  ok(res, await intelligence.recommend(ctx, draft.taskId, draft))
})
endpoint('get', '/dashboard', 'workspace.read', null, reports.dashboard)
endpoint('get', '/analytics', 'analytics.read', null, reports.analytics)
scoped.get('/analytics.csv', async (req, res) => {
  const ctx = req.workspace
  requirePermission(ctx.member, 'analytics.read')
  await feature(ctx.db, 'Advanced analytics')
  const data = await reports.analytics(ctx, null, req.filters)
  await work.audit(ctx, 'report.exported', 'workspace', ctx.tenant._id, req.filters)
  res
    .attachment('analytics-' + data.from + '-' + data.to + '.csv')
    .type('text/csv')
    .send(reports.csv(data))
})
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
