import { it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { randomUUID } from 'node:crypto'
import { readdir, readFile, unlink } from 'node:fs/promises'
import { app } from '../../src/app.js'
import { connect, Tenant, User } from '../../src/models/index.js'
import { env, hash } from '../../src/config/index.js'
import { repository } from '../../src/repositories/index.js'

const db = 'ws_scope_' + randomUUID(),
  password = 'Workspace fixture only'
const api = request(app)
const headers = { Origin: env.CLIENT_URL, 'X-WorkSphere': '1' }
const users = {}
function call(who, method, path, data = {}) {
  const req = api[method]('/api/v1/tenants' + path).set(headers)
  if (who) req.set('Authorization', 'Bearer ' + users[who].accessToken)
  return method === 'get' ? req : req.send(data)
}
const get = (who, path) => call(who, 'get', path)
const post = (who, path, data) => call(who, 'post', path, data)
const patch = (who, path, data) => call(who, 'patch', path, data)
const del = (who, path, data) => call(who, 'delete', path, data)
const email = (name) => name + '@' + db.replaceAll('_', '-') + '.test'
let a, b
beforeAll(async () => {
  if (env.SMTP_HOST || !env.MONGODB_URI.startsWith('mongodb://127.0.0.1:27081/'))
    throw Error('Local tests only')
  await connect('mongodb://127.0.0.1:27081/' + db + '?replicaSet=rs0')
  const passwordHash = await bcrypt.hash(password, 4)
  for (const name of ['alice', 'bob', 'chris', 'admin', 'pending', 'extra', 'guest', 'last']) {
    await User.create({
      name,
      email: email(name),
      passwordHash,
      isEmailVerified: name !== 'pending',
      globalRole: name === 'admin' ? 'SuperAdmin' : 'User',
    })
    users[name] = (
      await api
        .post('/api/v1/auth/login')
        .set(headers)
        .send({ email: email(name), password })
        .expect(200)
    ).body.data
  }
})
afterAll(async () => {
  if (mongoose.connection.name === db) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
  for (const f of await readdir('.local/mail').catch(() => [])) {
    const path = '.local/mail/' + f
    if (
      (await readFile(path, 'utf8'))
        .split('\n')[0]
        .endsWith('@' + db.replaceAll('_', '-') + '.test')
    )
      await unlink(path)
  }
})
it('requires authentication and email verification, rejects mass assignment', async () => {
  await get(null, '').expect(401)
  await post('pending', '', { name: 'Workspace', slug: 'good' }).expect(403)
  await post('alice', '', { name: 'Workspace', slug: 'bad', ownerId: 'forged' }).expect(400)
  await post('alice', '', { name: 'Workspace', slug: 'Bad slug' }).expect(400)
})
it('creates the tenant, owner, directory, audit and free plan atomically', async () => {
  for (const [who, slug] of [
    ['alice', 'alpha'],
    ['bob', 'beta'],
  ]) {
    const res = await post(who, '', { slug, name: slug + ' workspace' }).expect(201)
    const repo = repository(res.body.data._id)
    if (slug === 'alpha') a = repo
    else b = repo
    expect((await repo.members.one()).role).toBe('Owner')
    expect((await repo.billing.one()).plan).toBe('Free')
    expect(await repo.audit.count()).toBe(1)
    expect((await get(who, '')).body.data.map((t) => t.slug)).toEqual([slug])
  }
  await post('chris', '', { name: 'duplicate', slug: 'alpha' }).expect(409)
  expect((await get('chris', '')).body.data).toEqual([])
})
it('denies outside reads, edits, deletes and administrator bypass without disclosing existence', async () => {
  for (const who of ['bob', 'admin']) {
    const res = await get(who, '/alpha').expect(404)
    expect(res.body).toEqual((await get(who, '/missing')).body)
    await get(who, '/alpha/members').expect(404)
    await patch(who, '/alpha', { name: 'bad' }).expect(404)
    await del(who, '/alpha').expect(404)
  }
  await patch('alice', '/alpha', { tenantId: (await b.members.one()).tenantId }).expect(400)
  await get('alice', '/alpha?tenantId=spoof').expect(400)
  expect((await get('alice', '/alpha')).body.data.name).toBe('alpha workspace')
  expect(await a.audit.count({ action: 'access.denied' })).toBeGreaterThan(0)
})
it('restricts lookup, aggregation, update and removal to the repository scope', async () => {
  const foreign = await b.members.one()
  expect(await a.members.one({ _id: foreign._id })).toBeNull()
  expect(await a.members.update({ _id: foreign._id }, { role: 'Manager' })).toBeNull()
  expect((await a.members.remove({ _id: foreign._id })).deletedCount).toBe(0)
  expect(await a.members.aggregate({ tenantId: foreign.tenantId }, [{ $count: 'n' }])).toEqual([
    { n: 1 },
  ])
  expect(() => a.members.aggregate({}, [{ $unionWith: 'memberships' }])).toThrow()
  expect(() => a.members.update({}, { $set: { tenantId: foreign.tenantId } })).toThrow()
  expect(() => a.members.many({}, { $rename: { role: 'tenantId' } })).toThrow()
  expect(() => repository('')).toThrow()
})
it('excludes suspended tenants from discovery and immediately rejects active sessions', async () => {
  await Tenant.updateOne({ slug: 'alpha' }, { status: 'suspended' })
  await get('alice', '/alpha').expect(404)
  expect((await get('alice', '')).body.data).toEqual([])
  await Tenant.updateOne({ slug: 'alpha' }, { status: 'active' })
  await patch('alice', '/alpha', { name: 'Alpha Team' }).expect(200)
  await patch('alice', '/alpha/members/me', { skills: ['React'] }).expect(200)
  expect((await get('alice', '/alpha/members')).body.data[0].skills).toEqual(['React'])
})

async function invite(name, role = 'Employee', slug = 'alpha', who = 'alice') {
  const res = await post(who, '/' + slug + '/invitations', { email: email(name), role }).expect(201)
  expect(res.text).not.toContain('token')
  return tokenFor(name, slug)
}
async function tokenFor(name, slug, excluded) {
  for (const f of await readdir('.local/mail')) {
    const text = await readFile('.local/mail/' + f, 'utf8')
    if (
      text.startsWith(email(name) + '\n') &&
      text.includes('/invite/' + slug + '#') &&
      !text.endsWith(excluded)
    ) {
      const token = text.split('#').pop()
      if (
        await (slug === 'alpha' ? a : b).invitations.one({
          tokenHash: hash(token),
          status: 'pending',
        })
      )
        return token
    }
  }
  throw Error('No invitation')
}
const accept = (name, token, slug = 'alpha') =>
  post(name, '/' + slug + '/invitations/accept', { token })
it('binds invitations to tenant, email, expiry, resend and one-time use', async () => {
  const token = await invite('bob', 'Manager')
  await accept('bob', token, 'beta').expect(400)
  await accept('chris', token).expect(400)
  const res = await get('alice', '/alpha/invitations').expect(200)
  expect(res.text).not.toContain('tokenHash')
  const id = res.body.data[0]._id
  await post('alice', '/alpha/invitations/' + id + '/resend').expect(201)
  const replacement = await tokenFor('bob', 'alpha', token)
  await accept('bob', token).expect(400)
  await accept('bob', replacement).expect(200)
  await accept('bob', replacement).expect(400)
  const expired = await invite('extra')
  await a.invitations.update({ email: email('extra') }, { expiresAt: new Date(0) })
  await accept('extra', expired).expect(400)
  const expiredId = (await a.invitations.one({ email: email('extra') }))._id
  await del('alice', '/alpha/invitations/' + expiredId).expect(200)
  await accept('extra', expired).expect(400)
})
it('isolates roles and skills for a multi-workspace user and prevents role escalation', async () => {
  expect((await get('bob', '')).body.data.map((t) => t.role)).toEqual(['Manager', 'Owner'])
  await patch('bob', '/alpha/members/me', { skills: ['Node'] }).expect(200)
  expect((await get('bob', '/beta')).body.data.member.skills).toEqual([])
  await patch('bob', '/alpha', { name: 'Denied' }).expect(403)
  await post('bob', '/alpha/invitations', { role: 'Manager', email: email('extra') }).expect(403)
  await patch('bob', '/alpha/members/me', { role: 'Owner' }).expect(400)
  await accept('chris', await invite('chris')).expect(200)
  const owner = await a.members.one({ role: 'Owner' })
  await patch('chris', '/alpha/members/' + owner._id, { role: 'Manager' }).expect(403)
  await del('alice', '/alpha/members/' + owner._id).expect(409)
  await patch('alice', '/alpha/members/' + owner._id, { role: 'Employee' }).expect(409)
  const foreign = await b.members.one()
  await del('alice', '/alpha/members/' + foreign._id).expect(404)
  await patch('alice', '/alpha/members/' + foreign._id, { role: 'Employee' }).expect(404)
  await get('chris', '/alpha/invitations').expect(403)
})
it('filters private projects, tasks and foreign references even for owners and managers', async () => {
  const foreign = (
    await post('bob', '/beta/projects', { name: 'Beta only', template: 'Bug tracking' }).expect(201)
  ).body.data
  await get('alice', '/alpha/projects/' + foreign._id).expect(404)
  await get('alice', '/alpha/projects/' + foreign._id + '/tasks').expect(404)
  await patch('alice', '/alpha/projects/' + foreign._id + '/access', {
    visibility: 'Workspace',
    memberIds: [],
  }).expect(404)
  await post('bob', '/beta/projects', { name: 'Forged', memberIds: [users.alice.user._id] }).expect(
    400,
  )
  await post('chris', '/alpha/projects', { name: 'Denied' }).expect(403)
  const project = (
    await post('bob', '/alpha/projects', {
      name: 'Private plan',
      visibility: 'Private',
      template: 'Software development',
    }).expect(201)
  ).body.data
  const path = '/alpha/projects/' + project._id
  await get('alice', path).expect(404)
  await get('chris', path + '/tasks').expect(404)
  expect((await get('alice', '/alpha/projects')).body.data).toEqual([])
  await patch('bob', path + '/access', {
    visibility: 'Private',
    memberIds: [users.admin.user._id],
  }).expect(400)
  await patch('bob', path + '/access', {
    visibility: 'Private',
    memberIds: [users.chris.user._id],
  }).expect(200)
  expect((await get('chris', path + '/tasks')).body.data).toHaveLength(3)
  await patch('chris', path + '/access', { visibility: 'Workspace', memberIds: [] }).expect(403)
  await patch('bob', path + '/access', { visibility: 'Private', memberIds: [] }).expect(200)
  await get('chris', path).expect(404)
})
it('prevents concurrent membership quota overrun and removes access immediately', async () => {
  await accept('extra', await invite('extra')).expect(200)
  const names = ['guest', 'last']
  const tokens = await Promise.all(names.map((n) => invite(n)))
  const results = await Promise.all(tokens.map((token, i) => accept(names[i], token)))
  expect(results.map((r) => r.status).sort()).toEqual([200, 409])
  expect(await a.members.count({ status: 'active' })).toBe(5)
  const m = await a.members.one({ userId: users.chris.user._id })
  await patch('alice', '/alpha/members/' + m._id, { role: 'Manager' }).expect(200)
  expect((await get('chris', '/alpha')).body.data.permissions).toContain('projects.manage')
  await a.members.update({ _id: m._id }, { status: 'suspended' })
  await get('chris', '/alpha').expect(404)
  await a.members.update({ _id: m._id }, { status: 'active' })
  await a.tasks.update({}, { assigneeId: m.userId })
  await del('alice', '/alpha/members/' + m._id).expect(200)
  expect(await a.tasks.count({ assigneeId: m.userId })).toBe(0)
  await get('chris', '/alpha').expect(404)
  expect((await get('chris', '')).body.data).toEqual([])
})
it('serializes project quotas, keeps settings separate and rejects stale permissions', async () => {
  const requests = await Promise.all(
    ['First', 'Second', 'Third'].map((name) => post('bob', '/beta/projects', { name })),
  )
  expect(requests.map((r) => r.status).sort()).toEqual([201, 201, 409])
  expect(await b.projects.count()).toBe(3)
  expect(await a.projects.count()).toBe(1)
  await patch('bob', '/beta', { timezone: 'UTC' }).expect(200)
  expect((await get('alice', '/alpha')).body.data.timezone).toBe('Asia/Kolkata')
  const id = (await a.members.one({ userId: users.bob.user._id }))._id
  await patch('alice', '/alpha/members/' + id, { role: 'Employee' }).expect(200)
  await post('bob', '/alpha/projects', { name: 'Unauthorized' }).expect(403)
  await patch('alice', '/alpha/members/' + id, { role: 'Manager' }).expect(200)
})
it('requires reauthentication for ownership transfer and soft deletion', async () => {
  const next = await a.members.one({ userId: users.bob.user._id })
  await post('alice', '/alpha/transfer', { memberId: next._id, password: 'wrong' }).expect(403)
  await post('alice', '/alpha/transfer', {
    memberId: (await b.members.one())._id,
    password,
  }).expect(404)
  await post('alice', '/alpha/transfer', { memberId: next._id, password }).expect(200)
  expect(await a.members.count({ role: 'Owner' })).toBe(1)
  await patch('alice', '/alpha', { name: 'Denied' }).expect(403)
  await patch('bob', '/alpha', { name: 'Renamed workspace' }).expect(200)
  await del('bob', '/alpha', { password: 'wrong' }).expect(403)
  await del('bob', '/alpha', { password }).expect(200)
  await get('bob', '/alpha').expect(404)
  await get('bob', '/beta').expect(200)
  expect(await a.audit.count({ action: 'ownership.transferred' })).toBe(1)
})
