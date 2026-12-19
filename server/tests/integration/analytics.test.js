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

const name = 'ws_reports_' + randomUUID(),
  users = {},
  headers = { Origin: env.CLIENT_URL, 'X-WorkSphere': '1' }
let a, p, privateId, foreign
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
  await a.billing.update({}, { plan: 'Pro' })
  await create(users.outside.user, { name: 'Other', slug: 'other' })
  for (const key of ['worker', 'peer'])
    await a.members.create({ userId: uid(key), role: key === 'peer' ? 'Manager' : 'Employee' })
  p = (await post('first/projects', { name: 'Product', memberIds: [uid('worker')] }).expect(201))
    .body.data._id
  privateId = (await post('first/projects', { name: 'Secret', visibility: 'Private' }).expect(201))
    .body.data._id
  foreign = (await post('other/projects', { name: 'Outside' }, 'outside').expect(201)).body.data._id
  await patch('first/projects/' + p, {
    name: '=SUM(1,2)',
    status: 'Active',
    milestones: [{ name: 'Past review', date: '2025-03-09', done: false }],
  }).expect(200)
  await post('first/tasks', {
    title: 'Late',
    projectId: p,
    dueDate: '2025-03-09',
    assigneeId: uid('worker'),
    estimatedHours: 8,
    remainingHours: 3,
  }).expect(201)
  await post('first/tasks', { title: 'Upcoming', projectId: p, dueDate: '2099-02-01' }).expect(201)
  await post('first/tasks', { title: 'Hidden', projectId: privateId }).expect(201)
  for (const [i, time] of ['04:59:59', '05:00:00', '27:59:59', '28:00:00'].entries()) {
    const [h, m, s] = time.split(':').map(Number)
    const date = new Date(Date.UTC(2025, 2, 9, h, m, s))
    await a.tasks.create({
      projectId: p,
      status: 'Completed',
      title: 'DST',
      createdAt: date,
      completedAt: date,
      taskNumber: 10 + i,
      actualHours: 2,
    })
  }
  await a.risks.create({ projectId: p, riskLevel: 'High' })
})
afterAll(async () => {
  if (mongoose.connection.name === name) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

it('aggregates current visibility, effort gaps and plan by role', async () => {
  const read = async (who) => (await get('first/dashboard?days=7', who).expect(200)).body.data
  const owner = await read('lead')
  expect(owner.plan.plan).toBe('Pro')
  expect(owner.totals).toMatchObject({
    projects: 2,
    total: 7,
    completed: 4,
    overdue: 1,
    employees: 1,
    members: 3,
  })
  expect(owner.daily).toHaveLength(7)
  const manager = await read('peer')
  expect(manager.plan).toBeUndefined()
  expect(manager.totals).toMatchObject({
    total: 6,
    active: 1,
    open: 2,
    rate: 67,
    missingEstimate: 5,
    missingActual: 2,
  })
  expect(manager.workload).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ hours: 3, count: 1 }),
      expect.objectContaining({ name: 'Unassigned', unknown: 1 }),
    ]),
  )
  expect(manager.progress[0].lateMilestones).toBe(1)
  expect(manager.riskLevels).toEqual({ High: 1 })
  expect(manager.upcoming[0].title).toBe('Upcoming')
  expect(JSON.stringify(manager)).not.toContain(privateId)
  const personal = await read('worker')
  expect(personal.totals.total).toBe(1)
  expect(personal.assigned[0].title).toBe('Late')
  expect(personal.activity).toEqual([])
  expect(personal.workload).toBeUndefined()
  expect(personal.riskLevels).toBeUndefined()
})
const day = '?from=2025-03-09&to=2025-03-09'
it('counts both endpoints of a 23 hour local day and groups by current assignee', async () => {
  const data = (await get('first/analytics' + day, 'peer').expect(200)).body.data
  expect(data.daily).toEqual([
    { date: '2025-03-09', created: 2, completed: 2, overdue: 1, activity: 0 },
  ])
  expect(data.weekly).toEqual(data.daily)
  expect(data.totals).toMatchObject({ total: 3, completed: 2, actual: 4, estimated: 8 })
  const scoped = (
    await get('first/analytics' + day + '&projectId=' + p + '&memberId=' + uid('worker')).expect(
      200,
    )
  ).body.data
  expect(scoped.statuses).toEqual({ 'To Do': 1 })
  expect(scoped.workload).toHaveLength(1)
})
it('rejects invalid ranges and prevents private, role and cross-workspace reads', async () => {
  for (const q of [
    '?days=8',
    '?from=2025-01-01',
    '?from=2025-01-01&to=2026-01-02',
    '?tenantId=x',
    '?page=0',
  ])
    await get('first/dashboard' + q).expect(400)
  await get('first/dashboard', 'outside').expect(404)
  await get('first/dashboard?memberId=' + uid('peer'), 'worker').expect(403)
  for (const path of ['first/analytics', 'first/analytics.csv']) {
    await get(path, 'worker').expect(403)
    await get(path + '?projectId=' + privateId, 'peer').expect(404)
    await get(path + '?projectId=' + foreign).expect(404)
    await get(path + '?memberId=' + uid('outside')).expect(404)
  }
})
it('exports escaped scoped data and logs downloads', async () => {
  const result = await get('first/analytics.csv' + day, 'peer').expect(200)
  expect(result.headers['content-disposition']).toContain('attachment')
  expect(result.text).toContain("'=SUM(1,2)")
  expect(result.text).not.toContain('Secret')
  expect(await a.audit.count({ action: 'report.exported' })).toBe(1)
})
it('tracks assignment changes and revokes dashboard visibility when access changes', async () => {
  const t = await a.tasks.one({ title: 'Upcoming' })
  await patch('first/tasks/' + t._id, { assigneeId: uid('worker'), version: t.version }).expect(200)
  const read = async (who) => (await get('first/dashboard', who).expect(200)).body.data
  expect((await read('worker')).upcoming[0].title).toBe('Upcoming')
  expect((await read('lead')).activity.map((e) => e.action)).toContain('task.assigned')
  await patch('first/projects/' + p + '/access', {
    visibility: 'Private',
    memberIds: [uid('worker')],
  }).expect(200)
  expect((await read('peer')).totals.projects).toBe(0)
  expect((await read('lead')).activity.map((e) => e.action)).toContain('project.access')
  await patch('first/projects/' + p + '/access', {
    visibility: 'Workspace',
    memberIds: [uid('worker')],
  }).expect(200)
})
it('paginates activity and excludes archived work', async () => {
  for (let i = 0; i < 9; i++)
    await a.activity.create({ projectId: p, userId: uid('worker'), summary: 'Viewed ' + i })
  const first = (await get('first/dashboard', 'worker')).body.data
  expect(first.more).toBe(true)
  expect(first.activity).toHaveLength(8)
  expect(first.weekly.reduce((n, w) => n + w.activity, 0)).toBe(9)
  expect((await get('first/dashboard?page=2', 'worker')).body.data.activity).toHaveLength(1)
  await patch('first/projects/' + p, { status: 'Archived' }).expect(200)
  const data = (await get('first/dashboard', 'peer')).body.data
  expect(data.totals.total).toBe(0)
  expect(data.activity).toEqual([])
  expect(data.totals.rate).toBeNull()
})
