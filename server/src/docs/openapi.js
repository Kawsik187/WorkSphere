import { z } from 'zod'
import { input } from '../validators/tenants.js'
import { schemas } from '../validators/auth.js'
const string = { type: 'string' }
const user = {
  type: 'object',
  properties: {
    _id: string,
    name: string,
    email: string,
    bio: string,
    preferences: { type: 'object' },
    isEmailVerified: { type: 'boolean' },
    globalRole: string,
    createdAt: string,
    lastLoginAt: string,
  },
}
const login = { type: 'object', properties: { user, accessToken: string } }
const devices = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      _id: string,
      current: { type: 'boolean' },
      agent: string,
      createdAt: string,
      expires: string,
      updatedAt: string,
    },
  },
}
const json = (schema) => ({ 'application/json': { schema } })
const failure = {
  description: 'Rejected request',
  content: json({
    type: 'object',
    properties: {
      success: { const: false },
      message: string,
      errorCode: string,
      fieldErrors: { type: 'object' },
    },
  }),
}
const paths = {}
function route(method, path, summary, auth, body, data = { type: 'null' }) {
  const write = method !== 'get'
  const parameters = write
    ? [
        {
          name: 'X-WorkSphere',
          in: 'header',
          required: true,
          schema: { type: 'string', const: '1' },
          example: '1',
        },
      ]
    : []
  if (path.includes('{slug}'))
    parameters.push({ name: 'slug', in: 'path', required: true, schema: string, example: 'acme' })
  if (path.includes('{id}'))
    parameters.push({
      name: 'id',
      in: 'path',
      required: true,
      schema: { type: 'string', format: 'uuid' },
    })
  const schema = write
    ? body
      ? z.toJSONSchema(typeof body === 'string' ? schemas[body] : body, {
          io: 'input',
          unrepresentable: 'any',
        })
      : { type: 'object' }
    : null
  if (schema?.properties?.email) schema.properties.email.example = 'alex@example.org'
  if (schema?.properties?.name) schema.properties.name.example = 'Alex Chen'
  const response = {
    description: 'Success',
    content: json({
      type: 'object',
      properties: { success: { const: true }, message: string, data },
    }),
  }
  paths[path] ??= {}
  paths[path][method] = {
    summary,
    parameters,
    security: auth ? [{ [auth]: [] }] : [],
    ...(write ? { requestBody: { required: true, content: json(schema) } } : {}),
    responses: {
      [body === 'register' ||
      (method === 'post' &&
        path.startsWith('/tenants') &&
        !path.endsWith('/accept') &&
        !path.endsWith('/transfer'))
        ? 201
        : 200]: response,
      400: failure,
      401: failure,
      403: failure,
      404: failure,
      409: failure,
      429: failure,
      500: failure,
      503: failure,
    },
  }
}
for (const path of ['health', 'ready'])
  route('get', '/' + path, path, null, null, { type: 'object', properties: { status: string } })
route('post', '/auth/register', 'Create account and session', null, 'register', login)
route('post', '/auth/login', 'Start session', null, 'login', login)
route('post', '/auth/refresh', 'Rotate session cookie', 'cookie', null, login)
route('post', '/auth/logout', 'End current session', 'cookie')
route('post', '/auth/forgot-password', 'Request a recovery link', null, 'forgot')
route('post', '/auth/reset-password', 'Consume reset link and end all sessions', null, 'reset')
route('post', '/auth/verify-email', 'Consume email confirmation', null, 'verify')
route('post', '/auth/resend-verification', 'Replace verification link', 'bearer')
route(
  'post',
  '/auth/change-password',
  'Change own password and end all sessions',
  'bearer',
  'change',
)
route('get', '/auth/me', 'Read own profile', 'bearer', null, user)
route('patch', '/auth/me', 'Update own profile', 'bearer', 'profile', user)
route('get', '/auth/sessions', 'List own sessions', 'bearer', null, devices)
route('delete', '/auth/sessions/{id}', 'Revoke own session', 'bearer')
const object = (properties) => ({ type: 'object', properties })
const array = (items) => ({ type: 'array', items })
const identity = { _id: string, name: string }
const workspace = object({ ...identity, role: string, slug: string })
const member = object({
  ...identity,
  role: string,
  userId: string,
  skills: array(string),
  weeklyCapacityHours: { type: 'number' },
})
const project = object({
  ...identity,
  key: string,
  memberIds: array(string),
  visibility: string,
  managerId: string,
})
const detail = object({
  ...identity,
  slug: string,
  permissions: array(string),
  member,
  usage: object({ count: { type: 'number' }, limit: { type: 'number' } }),
})
const invitation = object({ role: string, email: string })
for (const [method, path, title, key, result] of [
  ['get', '', 'List active memberships', null, array(workspace)],
  ['post', '', 'Create a workspace', 'create', workspace],
  ['get', '/{slug}', 'Member · Workspace and permissions', null, detail],
  ['patch', '/{slug}', 'Owner · Update organization', 'settings', object({ name: string })],
  ['delete', '/{slug}', 'Owner · Soft delete', 'close'],
  ['post', '/{slug}/transfer', 'Owner · Transfer ownership', 'transfer'],
  [
    'patch',
    '/{slug}/onboarding',
    'Owner · Advance setup',
    'progress',
    object({ step: { type: 'integer' } }),
  ],
  ['get', '/{slug}/members', 'Member · Team directory', null, array(member)],
  ['patch', '/{slug}/members/me', 'Member · Update own workspace profile', 'profile', member],
  ['patch', '/{slug}/members/{id}', 'Owner · Change role', 'role', object({ role: string })],
  ['delete', '/{slug}/members/{id}', 'Owner · Remove member', 'empty'],
  ['get', '/{slug}/invitations', 'Owner · List pending invitations', null, array(invitation)],
  ['post', '/{slug}/invitations', 'Owner · Invite by email', 'invite', invitation],
  ['post', '/{slug}/invitations/{id}/resend', 'Owner · Rotate invitation', 'empty', invitation],
  ['delete', '/{slug}/invitations/{id}', 'Owner · Cancel invitation', 'empty'],
  [
    'post',
    '/{slug}/invitations/accept',
    'Verified recipient · Accept invitation',
    'accept',
    object({ slug: string, role: string }),
  ],
  ['get', '/{slug}/projects', 'Member · Visible projects', null, array(project)],
  ['post', '/{slug}/projects', 'Manager or owner · Create project', 'project', project],
  ['get', '/{slug}/projects/{id}', 'Authorized project participant · Read project', null, project],
  [
    'patch',
    '/{slug}/projects/{id}/access',
    'Authorized manager or owner · Change team and visibility',
    'access',
    project,
  ],
  [
    'get',
    '/{slug}/projects/{id}/tasks',
    'Authorized participant · Starter tasks',
    null,
    array(object({ title: string, status: string, taskNumber: { type: 'number' } })),
  ],
])
  route(method, '/tenants' + path, title, 'bearer', key && input[key], result)
const task = object({
  ...z.toJSONSchema(input.newTask, { io: 'input' }).properties,
  _id: string,
  taskNumber: { type: 'integer' },
  version: { type: 'integer' },
  position: { type: 'number' },
  completedAt: string,
})
const file = object({
  _id: string,
  originalName: string,
  mimeType: string,
  size: { type: 'integer' },
})
const comment = object({ _id: string, authorId: string, content: string, mentions: array(string) })
const base = '/tenants/{slug}'
for (const [method, path, title, key, data] of [
  ['patch', '/projects/{id}', 'Manager · Edit, archive or restore project', 'editProject', project],
  [
    'get',
    '/projects/{id}/reports',
    'Manager · Project completion and hours',
    null,
    object({ total: { type: 'integer' }, done: { type: 'integer' }, counts: array(object({})) }),
  ],
  [
    'get',
    '/projects/{id}/activity',
    'Project activity',
    null,
    array(object({ summary: string, action: string, userId: string })),
  ],
  ['post', '/projects/{id}/tasks', 'Manager · Create project task', 'projectTask', task],
  ['get', '/projects/{id}/tasks', 'Project tasks', null, array(task)],
  ['get', '/tasks', 'Visible tasks ordered by task number', null, array(task)],
  ['post', '/tasks', 'Manager · Create task', 'newTask', task],
  ['get', '/tasks/{id}', 'Read task', null, task],
  ['patch', '/tasks/{id}', 'Manager or assignee · Update task with version', 'editTask', task],
  ['patch', '/tasks/{id}/move', 'Manager or assignee · Insert before task or append', 'move', task],
  ['delete', '/tasks/{id}', 'Manager · Delete unlinked task', 'deleteTask'],
  ['get', '/tasks/{id}/comments', 'Latest 200 comments', null, array(comment)],
  ['post', '/tasks/{id}/comments', 'Post comment and notify mentions', 'comment', comment],
  ['get', '/tasks/{id}/attachments', 'List files', null, array(file)],
  ['post', '/tasks/{id}/attachments', 'Upload protected file', null, file],
  ['get', '/tasks/{id}/attachments/{fileId}', 'Download protected file'],
  ['delete', '/tasks/{id}/attachments/{fileId}', 'Uploader or manager · Remove file', 'empty'],
  [
    'get',
    '/calendar',
    'Calendar events',
    null,
    array(object({ date: string, type: string, projectId: string, name: string })),
  ],
  [
    'get',
    '/search',
    'Search authorized tasks, projects and members',
    null,
    object({
      results: array(object({ type: string, id: string, name: string })),
      more: { type: 'boolean' },
    }),
  ],
  [
    'get',
    '/mentions',
    'Personal mentions',
    null,
    array(object({ title: string, resourceId: string, isRead: { type: 'boolean' } })),
  ],
  ['patch', '/mentions/{id}', 'Mark own mention as read', 'empty'],
]) {
  route(method, base + path, title, 'bearer', key && input[key], data)
  const op = paths[base + path][method]
  if (path.includes('{fileId}'))
    op.parameters.push({
      in: 'path',
      name: 'fileId',
      required: true,
      schema: { type: 'string', format: 'uuid' },
    })
  if (method === 'get') {
    const query = path.endsWith('/tasks')
      ? input.page
      : path === '/search'
        ? input.search
        : path === '/calendar'
          ? input.calendar
          : null
    if (query) {
      const schema = z.toJSONSchema(query, { io: 'input' })
      for (const [name, property] of Object.entries(schema.properties))
        op.parameters.push({
          in: 'query',
          name,
          schema: property,
          required: schema.required?.includes(name) || false,
        })
    }
  }
}
const binary = { type: 'string', format: 'binary' }
paths[base + '/tasks/{id}/attachments'].post.requestBody.content = {
  'multipart/form-data': { schema: { ...object({ file: binary }), required: ['file'] } },
}
paths[base + '/tasks/{id}/attachments/{fileId}'].get.responses[200].content = {
  'application/octet-stream': { schema: binary },
}
export const spec = {
  openapi: '3.1.0',
  info: {
    title: 'WorkSphere',
    version: '1.0.0',
    description:
      'Use the same origin as CLIENT_URL. Send JSON on writes except multipart file uploads, including an empty object for parameterless actions. Passwords require 10 characters and at most 72 UTF-8 bytes.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      cookie: { type: 'apiKey', in: 'cookie', name: 'ws_refresh' },
    },
  },
  paths,
}
