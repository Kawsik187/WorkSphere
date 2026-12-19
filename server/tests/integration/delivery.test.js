import { it, expect, beforeAll, afterAll } from 'vitest'
import { createServer } from 'node:http'
import { io } from 'socket.io-client'
import { attachLive } from '../../src/sockets/live.js'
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

const name = 'ws_delivery_' + randomUUID(),
  users = {},
  headers = { Origin: env.CLIENT_URL, 'X-WorkSphere': '1' }
let a, b, p, privateId, foreign, task, second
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
const del = (path, data, who) => send('delete', path, data, who)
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
  a = repository((await create(users.lead.user, { name: 'First', slug: 'first' }))._id)
  b = repository((await create(users.outside.user, { name: 'Other', slug: 'other' }))._id)
  for (const key of ['worker', 'peer'])
    await a.members.create({ userId: uid(key), role: 'Employee' })
  p = (await post('first/projects', { name: 'Product', memberIds: [uid('worker')] }).expect(201))
    .body.data._id
  privateId = (await post('first/projects', { name: 'Secret', visibility: 'Private' }).expect(201))
    .body.data._id
  foreign = (await post('other/projects', { name: 'Outside' }, 'outside').expect(201)).body.data._id
})
afterAll(async () => {
  if (mongoose.connection.name === name) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})
it('edits projects, validates management, deadlines and milestones', async () => {
  await patch('first/projects/' + p, { managerId: uid('outside') }).expect(400)
  await patch('first/projects/' + p, { name: 'Denied' }, 'worker').expect(403)
  await patch('first/projects/' + p, { startDate: '2026-03-02', dueDate: '2026-03-01' }).expect(400)
  await patch('first/projects/' + p, {
    status: 'Active',
    managerId: uid('lead'),
    dueDate: '2026-03-12',
    milestones: [{ name: 'Review', date: '2026-03-10', done: false }],
  }).expect(200)
})
it('validates project, tenant, permission and assignee at creation', async () => {
  for (const key of ['outside', 'peer'])
    await post('first/tasks', { projectId: p, title: 'Invalid', assigneeId: uid(key) }).expect(400)
  await post('first/tasks', { title: 'Invalid', projectId: foreign }).expect(404)
  await post('first/tasks', { title: 'Invalid', tenantId: 'bogus', projectId: p }).expect(400)
  await post('first/tasks', { projectId: p, title: 'Denied' }, 'worker').expect(403)
  task = (
    await post('first/projects/' + p + '/tasks', {
      title: 'Homepage',
      estimatedHours: 8,
      assigneeId: uid('worker'),
      dueDate: '2026-03-08',
    }).expect(201)
  ).body.data
  second = (
    await post('first/tasks', {
      projectId: p,
      title: 'Navigation',
      dependencyIds: [task._id],
    }).expect(201)
  ).body.data
  expect(task.taskNumber).not.toEqual(second.taskNumber)
  expect(task.version).toBe(0)
})
it('isolates reads, writes, deletes, dependencies and private records', async () => {
  const hidden = (await post('first/tasks', { projectId: privateId, title: 'Secret draft' })).body
    .data
  const outside = (await post('other/tasks', { projectId: foreign, title: 'Unrelated' }, 'outside'))
    .body.data
  for (const [id, who] of [
    [hidden._id, 'worker'],
    [outside._id, 'lead'],
  ]) {
    await get('first/tasks/' + id, who).expect(404)
    await patch('first/tasks/' + id, { version: 0, status: 'Completed' }, who).expect(404)
    await get('first/tasks/' + id + '/comments', who).expect(404)
    await patch('first/tasks/' + task._id, { version: 0, parentTaskId: id }).expect(400)
  }
  await del('first/tasks/' + outside._id, { version: 0 }).expect(404)
  expect(await b.tasks.count()).toBe(1)
  expect((await get('first/tasks', 'worker')).body.data).toHaveLength(2)
  await patch('first/tasks/' + task._id, { version: 0, dependencyIds: [second._id] }).expect(400)
  await patch('first/tasks/' + task._id, { version: 0, parentTaskId: second._id }).expect(400)
  await patch('first/tasks/' + task._id, { version: 0, assigneeId: uid('outside') }).expect(400)
})
it('accepts only one simultaneous edit and enforces assignee fields', async () => {
  const path = 'first/tasks/' + task._id
  await patch(path, { version: 0, title: 'No' }, 'worker').expect(403)
  await patch(path, { version: 0, status: 'Completed' }, 'peer').expect(403)
  const results = await Promise.all(
    [1, 2].map((actualHours) => patch(path, { version: 0, actualHours }, 'worker')),
  )
  expect(results.map((r) => r.status).sort()).toEqual([200, 409])
  await patch(path + '/move', { version: 0, status: 'Completed' }, 'worker').expect(409)
  await patch(path + '/move', { version: 1, status: 'Completed' }, 'worker').expect(200)
  expect((await get(path)).body.data.completedAt).toBeTruthy()
  await get('first/projects/' + p + '/reports', 'worker').expect(403)
  expect((await get('first/projects/' + p + '/reports')).body.data.completion).toBe(50)
})
it('persists ordering between and within columns, including reopening', async () => {
  const path = 'first/tasks/' + task._id
  const move = (version, beforeId) =>
    patch(path + '/move', { version, status: 'To Do', beforeId }).expect(200)
  await move(2, second._id)
  expect((await get(path)).body.data.position).toBeLessThan(second.position)
  await move(3, null)
  expect((await get(path)).body.data.position).toBeGreaterThan(second.position)
  expect((await get(path)).body.data.completedAt).toBeNull()
  await del(path, { version: 4 }).expect(409)
})
it('stores comments, validates mentions and records activity', async () => {
  const path = 'first/tasks/' + task._id + '/comments'
  await post(path, { content: 'Check this', mentions: [uid('outside')] }, 'worker').expect(400)
  await post(path, { content: 'Check this', mentions: [uid('lead')] }, 'worker').expect(201)
  expect((await get(path)).body.data[0].content).toBe('Check this')
  expect(await a.notifications.count({ userId: uid('lead'), type: 'mention' })).toBe(1)
  expect((await get('first/projects/' + p + '/activity')).body.data[0].action).toBe(
    'comment.created',
  )
})
it('archives read-only projects and restores editing', async () => {
  await patch('first/projects/' + p, { status: 'Archived' }).expect(200)
  await patch('first/tasks/' + task._id, { version: 4, status: 'Completed' }).expect(409)
  await post('first/tasks', { projectId: p, title: 'Blocked' }).expect(409)
  await patch('first/projects/' + p, { status: 'Active' }).expect(200)
  const child = (
    await post('first/tasks', { projectId: p, title: 'Child', parentTaskId: task._id })
  ).body.data
  await del('first/tasks/' + child._id, { version: 0 }).expect(200)
  await get('first/tasks/' + child._id).expect(404)
})

it('limits calendar, search and mentions to readable records', async () => {
  const response = await get('first/calendar?from=2026-03-01&to=2026-03-31', 'worker').expect(200)
  expect(response.body.data.map((e) => e.type).sort()).toEqual(['Milestone', 'Project', 'Task'])
  await get('first/calendar?from=2026-01-01&to=2026-12-31').expect(400)
  expect((await get('first/search?q=secret', 'worker')).body.data.results).toEqual([])
  expect((await get('first/search?q=secret', 'lead')).body.data.results).toHaveLength(2)
  expect((await get('first/search?q=Unrelated')).body.data.results).toEqual([])
  const hidden = await a.notifications.create({
    userId: uid('worker'),
    projectId: privateId,
    type: 'mention',
    deduplicationKey: 'private-mention-check',
  })
  await patch('first/mentions/' + hidden._id, {}, 'worker').expect(200)
  expect((await a.notifications.one({ _id: hidden._id })).isRead).toBe(false)
  const mention = (await get('first/mentions')).body.data[0]
  await patch('first/mentions/' + mention._id, {}, 'worker').expect(200)
  expect((await get('first/mentions')).body.data[0].isRead).toBe(false)
  await patch('first/mentions/' + mention._id, {}).expect(200)
  expect((await get('first/mentions')).body.data[0].isRead).toBe(true)
})
it('protects file content, rejects disguised bytes, validates quota and restricts deletion', async () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lL8AAAAASUVORK5CYII=',
    'base64',
  )
  const path = 'first/tasks/' + task._id + '/attachments'
  const upload = (data, file = 'sample.png') =>
    req('worker', 'post', path).attach('file', data, file)
  await upload(Buffer.from('invalid image')).expect(400)
  await upload(png, 'image.exe').expect(400)
  const limit = env.MAX_TENANT_STORAGE
  try {
    env.MAX_TENANT_STORAGE = 1
    await upload(png).expect(409)
  } finally {
    env.MAX_TENANT_STORAGE = limit
  }
  const res = await upload(png).expect(201)
  expect(res.text).not.toContain('storageKey')
  const url = path + '/' + res.body.data._id
  expect((await get(path)).text).not.toContain('storageKey')
  const downloaded = await get(url, 'worker').expect(200)
  expect(downloaded.body.equals(png)).toBeTruthy()
  expect(downloaded.headers['content-disposition']).toContain('attachment')
  await get(url.replace('first', 'other'), 'outside').expect(404)
  await get(url.replace(task._id, second._id)).expect(404)
  await del(url, {}, 'peer').expect(403)
  await patch('first/projects/' + p + '/access', {
    memberIds: [uid('worker')],
    visibility: 'Private',
  }).expect(200)
  await get(url, 'peer').expect(404)
  await del(url, {}, 'worker').expect(200)
  await get(url).expect(404)
  expect(await a.attachments.count()).toBe(0)
})
it('authenticates live clients, filters private events and evicts revoked members', async () => {
  const server = createServer(app)
  const live = attachLive(server)
  app.locals.live = live
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const clients = []
  function start(key) {
    const socket = io('http://127.0.0.1:' + server.address().port, {
      auth: { workspace: 'first', token: users[key].accessToken },
      transports: ['websocket'],
      extraHeaders: { Origin: env.CLIENT_URL },
      reconnection: false,
    })
    clients.push(socket)
    return socket
  }
  const wait = (socket, event) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Missing event ' + event)), 3000)
      socket.once(event, (...args) => {
        clearTimeout(timer)
        resolve(args)
      })
    })
  try {
    await wait(start('outside'), 'connect_error')
    const worker = start('worker'),
      peer = start('peer')
    await Promise.all([wait(worker, 'connect'), wait(peer, 'connect')])
    let leaked = false
    peer.on('comment.created', () => {
      leaked = true
    })
    const seen = wait(worker, 'comment.created')
    await post('first/tasks/' + task._id + '/comments', { content: 'Hello again' }).expect(201)
    expect(await seen).toEqual([])
    const evicted = wait(worker, 'disconnect')
    const membership = await a.members.one({ userId: uid('worker') })
    await del('first/members/' + membership._id, {}).expect(200)
    await evicted
    expect(leaked).toBe(false)
  } finally {
    clients.forEach((c) => c.close())
    delete app.locals.live
    await live.close()
  }
})
