import { refreshTenant, startJobs } from '../../src/services/jobs.js'
import { run } from '../../src/services/automations.js'
import { Tenant } from '../../src/models/index.js'
import { digests, security, sendNotice } from '../../src/services/notifications.js'
import { vi } from 'vitest'
import { mail } from '../../src/services/mail.js'
vi.mock('../../src/services/mail.js', () => ({ mail: vi.fn() }))
import { it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { randomUUID } from 'node:crypto'
import { app } from '../../src/app.js'
import { connect, User } from '../../src/models/index.js'
import { env } from '../../src/config/index.js'
import { repository } from '../../src/repositories/index.js'
import { login } from '../../src/services/auth.js'
import { create } from '../../src/services/tenants.js'

const name = 'ws_planning_' + randomUUID(),
  users = {},
  headers = { Origin: env.CLIENT_URL, 'X-WorkSphere': '1' }
let a, p, privateId, foreign, tenant, item
function req(who, method, path) {
  const api = request(app)
  return api[method]('/api/v1/tenants/' + path)
    .set(headers)
    .set('Authorization', 'Bearer ' + users[who].accessToken)
}
function send(method, path, data, who = 'lead') {
  const request = req(who, method, path)
  return method === 'get' ? request : request.send(data)
}
const get = (path, who) => send('get', path, null, who)
const post = (path, data, who) => send('post', path, data, who)
const patch = (path, data, who) => send('patch', path, data, who)

const uid = (key) => users[key].user._id
beforeAll(async () => {
  if (!env.MONGODB_URI.startsWith('mongodb://127.0.0.1:27081/')) throw Error('Local only')
  await connect('mongodb://127.0.0.1:27081/' + name + '?replicaSet=rs0')
  const password = 'Development fixture',
    passwordHash = await bcrypt.hash(password, 4)
  for (const key of ['lead', 'worker', 'peer', 'outside']) {
    const email = key + '@example.org'
    await User.create({ name: key, email, passwordHash, isEmailVerified: true })
    users[key] = await login({ email, password }, 'Vitest')
  }
  a = repository(
    (await create(users.lead.user, { name: 'First', slug: 'first', timezone: 'America/New_York' }))
      ._id,
  )
  await create(users.outside.user, { name: 'Other', slug: 'other' })
  for (const key of ['worker', 'peer'])
    await a.members.create({ userId: uid(key), role: key === 'peer' ? 'Manager' : 'Employee' })
  p = (await post('first/projects', { name: 'Product', memberIds: [uid('worker')] }).expect(201))
    .body.data._id
  privateId = (await post('first/projects', { name: 'Secret', visibility: 'Private' }).expect(201))
    .body.data._id
  foreign = (await post('other/projects', { name: 'Outside' }, 'outside').expect(201)).body.data._id

  tenant = await Tenant.findOne({ slug: 'first' }).lean()
  await a.billing.update({}, { plan: 'Pro' })
  await a.members.update(
    { userId: uid('worker') },
    { skills: ['React'], weeklyCapacityHours: 14, department: 'UX' },
  )
  await a.members.create({ userId: uid('outside'), status: 'suspended', role: 'Employee' })
  await a.projects.update(
    { _id: p },
    { $addToSet: { memberIds: uid('outside') }, $set: { dueDate: '2020-01-01' } },
  )
  item = (
    await post('first/tasks', {
      title: 'Deadline',
      projectId: p,
      priority: 'Urgent',
      assigneeId: uid('worker'),
      dueDate: '2020-01-01',
      estimatedHours: 30,
      requiredSkills: ['React'],
    }).expect(201)
  ).body.data
})
afterAll(async () => {
  if (mongoose.connection.name === name) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})
it('scopes saved and draft candidates and team workload', async () => {
  const path = 'first/tasks/' + item._id + '/recommendations'
  const result = (await get(path).expect(200)).body.data
  expect(result.candidates.map((r) => r.userId).sort()).toEqual([uid('lead'), uid('worker')].sort())
  await get(path, 'worker').expect(403)
  await get(path, 'outside').expect(404)
  const body = {
    projectId: p,
    requiredSkills: ['React'],
    priority: 'High',
    estimatedHours: 8,
    remainingHours: null,
    startDate: null,
    dueDate: null,
  }
  await post('first/recommendations', body).expect(200)
  await post('first/recommendations', { ...body, projectId: privateId }, 'peer').expect(404)
  await post('first/recommendations', { ...body, projectId: foreign }).expect(404)
  const personal = (await get('first/workload', 'worker').expect(200)).body.data.rows
  expect(personal).toHaveLength(1)
  expect(personal[0]).toMatchObject({ hours: 30, status: 'Overloaded', free: 0 })
  expect((await get('first/workload?period=month&department=UX')).body.data.rows[0].capacity).toBe(
    60,
  )
  await get('first/workload?projectId=' + privateId, 'peer').expect(404)
  await get('first/workload?tenantId=bad').expect(400)
})
it('persists risk factors, excludes private and finished projects and deduplicates alerts', async () => {
  await get('first/risks', 'worker').expect(403)
  await get('first/projects/' + privateId + '/risk', 'peer').expect(404)
  await refreshTenant(tenant._id)
  await refreshTenant(tenant._id)
  expect(await a.risks.one({ projectId: p })).toMatchObject({
    riskLevel: 'High',
    riskScore: 70,
    overdue: [item._id],
  })
  expect(await a.notifications.count({ type: 'risk', userId: uid('lead') })).toBe(1)
  expect(
    await a.notifications.count({ type: 'urgent', userId: uid('worker'), priority: 'Critical' }),
  ).toBe(1)
  for (const status of ['Completed', 'Archived']) {
    await a.projects.update({ _id: privateId }, { status })
    expect((await get('first/risks')).body.data.map((r) => r.projectId)).toEqual([p])
  }
})
it('isolates recipient, read state, preferences and digest claims', async () => {
  const path = 'first/notifications'
  const notices = (await get(path + '?priority=Important&read=unread', 'worker').expect(200)).body
    .data
  const assigned = notices.rows.find((n) => n.type === 'assignment')
  expect(assigned.resourceId).toBe(item._id)
  await get(path, 'outside').expect(404)
  await patch(path + '/' + assigned._id + '/read', {}).expect(404)
  await patch(path + '/' + assigned._id + '/read', {}, 'worker').expect(200)
  const prefs = { important: false, general: false, digest: true, quiet: false, start: 22, end: 8 }
  await patch(path + '/preferences', prefs, 'worker').expect(200)
  await post('first/tasks', { projectId: p, title: 'Muted', assigneeId: uid('worker') }).expect(201)
  expect(await a.notifications.count({ type: 'assignment', userId: uid('worker') })).toBe(1)
  for (let i = 0; i < 2; i++) await digests({ db: a, tenant }, new Date('2026-01-01T17:00Z'))
  expect(mail).toHaveBeenCalledTimes(1)
  await patch(path + '/read-all', {}, 'worker').expect(200)
  expect((await get(path, 'worker')).body.data.unread).toBe(0)
  await a.members.update({ userId: uid('worker') }, { status: 'removed' })
  await get(path, 'worker').expect(404)
  await a.members.update({ userId: uid('worker') }, { status: 'active' })
})
it('checks subscription, ownership, conditions, idempotence and disabled rules', async () => {
  const path = 'first/automations'
  const rule = {
    name: 'Escalate',
    trigger: 'created',
    conditions: { projectId: p, priorities: ['High'] },
    actions: { type: 'label', value: 'Review' },
    enabled: true,
  }
  await post(path, rule, 'worker').expect(403)
  await a.billing.update({}, { plan: 'Free' })
  await post(path, rule).expect(409)
  await a.billing.update({}, { plan: 'Pro' })
  await post(path, { ...rule, conditions: { projectId: foreign } }).expect(404)
  await post(path, { ...rule, actions: { type: 'script' } }).expect(400)
  const { id } = (await post(path, rule).expect(200)).body.data
  await patch(path + '/' + id + '/enabled', { enabled: false }, 'peer').expect(404)
  const createTask = async (priority) =>
    (await post('first/tasks', { projectId: p, title: 'Rule', priority }).expect(201)).body.data
  expect((await createTask('Medium')).tags).toEqual([])
  const t = await createTask('High')
  expect(t.tags).toEqual(['Review'])
  const parent = await a.projects.one({ _id: p })
  await run({ db: a, tenant }, 'created', parent, t, t._id + ':0')
  await run({ db: a, tenant }, 'created', parent, t, 'nested', null, 1)
  expect(await a.executions.count({ ruleId: id })).toBe(1)
  await patch(path + '/' + id + '/enabled', { enabled: false }).expect(200)
  expect((await createTask('High')).tags).toEqual([])
  await patch(path + '/' + id, {
    ...rule,
    trigger: 'overdue',
    conditions: {},
    actions: { type: 'priority', value: 'Low' },
  }).expect(200)
  await refreshTenant(tenant._id)
  await refreshTenant(tenant._id)
  expect((await a.tasks.one({ _id: item._id })).priority).toBe('Low')
  expect((await get(path)).body.data.history).toHaveLength(2)
  await send('delete', path + '/' + id, {}).expect(200)
})
it('executes assignment, status and risk transitions and records failed actions', async () => {
  const path = 'first/automations'
  const createRule = async (trigger, conditions, actions) =>
    (await post(path, { name: trigger, trigger, conditions, actions, enabled: true }).expect(200))
      .body.data.id
  const project = (
    await post('first/projects', {
      name: 'Review',
      visibility: 'Private',
      memberIds: [uid('worker')],
      dueDate: '2020-01-01',
    }).expect(201)
  ).body.data
  const projectId = project._id
  const assigned = await createRule('assigned', { projectId }, { type: 'manager' })
  const status = await createRule(
    'status',
    { projectId, status: 'In Progress' },
    { type: 'priority', value: 'Urgent' },
  )
  const risk = await createRule('risk', { projectId, threshold: 60 }, { type: 'notify' })
  const t = (
    await post('first/tasks', {
      projectId,
      title: 'Missed target',
      assigneeId: uid('worker'),
      dueDate: '2020-01-01',
      estimatedHours: 1,
    }).expect(201)
  ).body.data
  expect(await a.executions.count({ ruleId: assigned, status: 'Succeeded' })).toBe(1)
  const changed = await patch(
    'first/tasks/' + t._id,
    { version: t.version, status: 'In Progress' },
    'worker',
  ).expect(200)
  expect(changed.body.data.priority).toBe('Urgent')
  expect(await a.executions.count({ ruleId: status })).toBe(1)
  await refreshTenant(tenant._id)
  await refreshTenant(tenant._id)
  expect(await a.executions.count({ ruleId: risk })).toBe(1)
  expect(await a.notifications.count({ type: 'riskRule', projectId })).toBe(1)
  await a.projects.update({ _id: projectId }, { $unset: { managerId: 1 } })
  await post('first/tasks', { projectId, title: 'No manager', assigneeId: uid('worker') }).expect(
    201,
  )
  expect(await a.executions.count({ ruleId: assigned, status: 'Failed' })).toBe(1)
  const hidden = (await get('first/notifications', 'peer')).body.data
  expect(JSON.stringify(hidden)).not.toContain(projectId)
})
it('rechecks access to notifications and rule owners after visibility and role changes', async () => {
  const path = 'first/automations'
  const body = {
    name: 'Manager rule',
    trigger: 'created',
    conditions: { projectId: p },
    actions: { type: 'label', value: 'Reviewed' },
    enabled: true,
  }
  const id = (await post(path, body, 'peer').expect(200)).body.data.id
  const notice = await a.notifications.one({ projectId: p, userId: uid('peer'), type: 'risk' })
  expect(notice).toBeTruthy()
  await a.projects.update({ _id: p }, { visibility: 'Private' })
  await patch('first/notifications/' + notice._id + '/read', {}, 'peer').expect(404)
  expect(
    (await get('first/notifications', 'peer')).body.data.rows.some((n) => n.projectId === p),
  ).toBe(false)
  await a.members.update({ userId: uid('peer') }, { role: 'Employee' })
  const task = (await post('first/tasks', { title: 'No access', projectId: p }).expect(201)).body
    .data
  expect(task.tags).toEqual([])
  expect(await a.executions.count({ ruleId: id, status: 'Failed' })).toBe(1)
  await get(path, 'peer').expect(403)
})
it('groups routine messages and delivers critical account events once despite quiet hours', async () => {
  const userId = uid('lead')
  const notice = {
    userId,
    type: 'summary',
    priority: 'General',
    title: 'Updates',
    deduplicationKey: 'summary:fixture',
    projectId: p,
  }
  for (let i = 0; i < 2; i++) await sendNotice({ db: a, tenant }, notice)
  expect(await a.notifications.one({ deduplicationKey: notice.deduplicationKey })).toMatchObject({
    items: 2,
  })
  const start = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: tenant.timezone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  )
  await patch('first/notifications/preferences', {
    important: true,
    general: true,
    digest: false,
    quiet: true,
    start,
    end: (start + 2) % 24,
  }).expect(200)
  await sendNotice(
    { db: a, tenant },
    { ...notice, deduplicationKey: 'quiet:fixture', title: 'Hidden in quiet hours' },
  )
  const event = { _id: randomUUID(), actorId: userId, action: 'session.revoked' }
  await security(event)
  await security(event)
  const result = (await get('first/notifications')).body.data.rows
  expect(result.filter((n) => n.type === 'security' && n.priority === 'Critical')).toHaveLength(1)
  expect(result.some((n) => n.title === 'Hidden in quiet hours')).toBe(false)
})
it('starts and schedules assessments, coalesces changes and skips inactive tenants', async () => {
  await a.risks.remove({ projectId: p })
  const jobs = startJobs()
  try {
    await vi.waitFor(async () => expect(await a.risks.one({ projectId: p })).toBeTruthy(), {
      timeout: 5000,
    })
    const before = await a.risks.one({ projectId: p })
    jobs.schedule(tenant._id)
    jobs.schedule(tenant._id)
    await vi.waitFor(
      async () => {
        const row = await a.risks.one({ projectId: p })
        expect(row.evaluatedAt.getTime()).toBeGreaterThan(before.evaluatedAt.getTime())
      },
      { timeout: 6000, interval: 150 },
    )
    expect(await a.risks.count({ projectId: p })).toBe(1)
    await Tenant.updateOne({ _id: tenant._id }, { status: 'deleted' })
    expect(await refreshTenant(tenant._id)).toBeUndefined()
  } finally {
    jobs.stop()
  }
})
