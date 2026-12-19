import { it, expect, beforeAll, afterAll, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { io } from 'socket.io-client'
import mongoose from 'mongoose'
import request from 'supertest'
import bcrypt from 'bcrypt'
import { app } from '../../src/app.js'
import { connect, User } from '../../src/models/index.js'
import { env } from '../../src/config/index.js'
import { repository } from '../../src/repositories/index.js'
import { login } from '../../src/services/auth.js'
import { create } from '../../src/services/tenants.js'
import { stripe } from '../../src/services/billing.js'
import { startProcessing, processTenant } from '../../src/services/queue.js'
import { attachLive, watchChanges } from '../../src/sockets/live.js'

vi.hoisted(() =>
  Object.assign(process.env, {
    STRIPE_SECRET_KEY: 'sk_test_fixture',
    STRIPE_WEBHOOK_SECRET: 'whsec_fixture',
    STRIPE_PRO_PRICE_ID: 'price_pro',
    STRIPE_ENTERPRISE_PRICE_ID: 'price_enterprise',
  }),
)
const name = 'ws_saas_' + randomUUID(),
  users = {},
  scope = 'tenants/cedar/'
let db, id, project
function api(method, path, who = 'owner') {
  const agent = request(app)
  return agent[method]('/api/v1/' + path)
    .set({
      Origin: env.CLIENT_URL,
      'X-WorkSphere': '1',
      Authorization: 'Bearer ' + users[who].accessToken,
    })
}
const get = (path, who) => api('get', scope + path, who)
const post = (path, data, who) => api('post', scope + path, who).send(data)
const status = (status, who = 'admin') =>
  api('patch', 'admin/tenants/' + id + '/status', who).send({ status, reason: 'Security review' })
beforeAll(async () => {
  await connect('mongodb://127.0.0.1:27081/' + name + '?replicaSet=rs0')
  const password = 'Testing local access!',
    passwordHash = await bcrypt.hash(password, 4)
  for (const key of ['owner', 'admin', 'staff']) {
    const email = key + '@saas.test'
    await User.create({
      name: key,
      email,
      passwordHash,
      isEmailVerified: true,
      ...(key === 'admin' && { globalRole: 'SuperAdmin' }),
    })
    users[key] = await login({ email, password }, 'Vitest')
  }
  id = (await create(users.owner.user, { name: 'Cedar', slug: 'cedar' }))._id
  db = repository(id)
  await db.members.create({ userId: users.staff.user._id, role: 'Employee' })
  project = (
    await post('projects', { name: 'Product', memberIds: [users.staff.user._id] }).expect(201)
  ).body.data._id
})
afterAll(async () => {
  vi.restoreAllMocks()
  if (mongoose.connection.name === name) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})
it('enforces Free quotas under contention, validates checkout and binds the customer', async () => {
  await get('workload').expect(403)
  const results = await Promise.all(
    ['First', 'Second', 'Third'].map((name) => post('projects', { name })),
  )
  expect(results.map((r) => r.status).sort()).toEqual([201, 201, 409])
  await post('billing/checkout', { plan: 'Pro' }, 'staff').expect(403)
  await db.members.update({ userId: users.staff.user._id }, { role: 'Manager' })
  await post('billing/checkout', { plan: 'Enterprise' }, 'staff').expect(403)
  await db.members.update({ userId: users.staff.user._id }, { role: 'Employee' })
  await post('billing/checkout', { plan: 'Free' }).expect(400)
  await post('billing/checkout', { plan: 'Pro', price: 'price_bad' }).expect(400)
  await post('billing/simulate', { plan: 'Pro' }).expect(403)
  vi.spyOn(stripe.customers, 'create').mockResolvedValue({ id: 'cus_local' })
  vi.spyOn(stripe.subscriptions, 'list').mockResolvedValue({ data: [] })
  vi.spyOn(stripe.checkout.sessions, 'list').mockResolvedValue({ data: [] })
  const checkout = vi
    .spyOn(stripe.checkout.sessions, 'create')
    .mockResolvedValue({ url: 'https://checkout.stripe.com/test' })
  await post('billing/checkout', { plan: 'Pro' }).expect(200)
  expect(checkout.mock.calls[0][0]).toMatchObject({
    customer: 'cus_local',
    line_items: [{ price: 'price_pro', quantity: 1 }],
    subscription_data: { metadata: { workspace: id } },
  })
  expect((await get('billing')).body.data.plan).toBe('Free')
  await post('billing/checkout', { plan: 'Enterprise' }).expect(409)
})
it('verifies Stripe signatures, reconciles subscription state and preserves overage on downgrade', async () => {
  const now = Math.floor(Date.now() / 1000)
  const sub = {
    id: 'sub_local',
    customer: 'cus_local',
    status: 'active',
    livemode: false,
    metadata: { workspace: id },
    items: {
      data: [
        {
          price: { id: 'price_pro' },
          current_period_start: now,
          current_period_end: now + 2592000,
        },
      ],
    },
  }
  const retrieve = vi.spyOn(stripe.subscriptions, 'retrieve').mockResolvedValue(sub)
  function hook(created, type = 'customer.subscription.updated', bad = false) {
    const payload = JSON.stringify({
      id: 'evt_' + created,
      created,
      type,
      livemode: false,
      data: {
        object: {
          id: 'sub_local',
          subscription: 'sub_local',
          customer: 'cus_local',
          currency: 'inr',
          status: 'open',
        },
      },
    })
    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: env.STRIPE_WEBHOOK_SECRET,
    })
    return request(app)
      .post('/api/v1/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', bad ? 'wrong' : signature)
      .send(payload)
  }
  await hook(10, undefined, true).expect(400)
  retrieve.mockResolvedValueOnce({ ...sub, customer: 'cus_other' })
  await hook(10).expect(400)
  await hook(10).expect(200)
  await hook(10).expect(200)
  expect(await db.receipts.count()).toBe(1)
  expect((await get('billing')).body.data.plan).toBe('Pro')
  await post('billing/checkout', { plan: 'Pro' }).expect(409)
  vi.spyOn(stripe.billingPortal.sessions, 'create').mockResolvedValue({
    url: 'https://billing.stripe.com/test',
  })
  await post('billing/portal', {}).expect(200)
  await post('projects', { name: 'Fourth' }).expect(201)
  expect((await api('get', 'admin/dashboard', 'admin')).body.data.testMRR).toBe(1999)
  sub.status = 'past_due'
  await hook(12, 'invoice.payment_failed').expect(200)
  expect((await get('billing')).body.data.usage.projects).toMatchObject({ count: 4, over: 1 })
  sub.status = 'active'
  await processTenant({ name: 'reconcile', data: { tenantId: id } })
  expect((await get('billing')).body.data.plan).toBe('Pro')
  sub.status = 'canceled'
  await hook(13, 'customer.subscription.deleted').expect(200)
  sub.status = 'active'
  await hook(11).expect(200)
  expect((await get('billing')).body.data.status).toBe('canceled')
  await post('projects', { name: 'Fifth' }).expect(409)
})
it('separates platform, audit and workspace privileges and strips sensitive metadata', async () => {
  await api('get', 'admin/dashboard').expect(403)
  await status('suspended', 'owner').expect(403)
  await get('audit-logs', 'staff').expect(403)
  await get('audit-logs', 'admin').expect(404)
  const row = await db.audit.create({
    action: 'member.role',
    metadata: { token: 'private-value', role: 'Employee' },
  })
  await get('audit-logs/' + row._id)
    .expect(200)
    .expect((r) => expect(r.text).not.toContain('private-value'))
  await api('patch', scope + 'audit-logs/' + row._id)
    .send({ severity: 'high' })
    .expect(404)
  const other = await create(users.owner.user, { name: 'Other', slug: 'other' })
  const foreign = await repository(other._id).audit.one()
  await get('audit-logs/' + foreign._id).expect(404)
  await get('audit-logs.csv').expect(200)
  await get('audit-logs?from=2026-01-01').expect(403)
  const saved = await db.billing.one()
  await db.billing.update({}, { plan: 'Enterprise', billingProvider: 'demo', status: 'active' })
  const report = (await get('audit-logs?actor=' + users.owner.user._id).expect(200)).body.data
  expect(report.report.length).toBeGreaterThan(0)
  expect(report.rows.every((r) => r.actorId === users.owner.user._id)).toBe(true)
  await db.billing.update(
    {},
    { plan: saved.plan, billingProvider: saved.billingProvider, status: saved.status },
  )
  await api('get', 'admin/tenants/' + id, 'admin')
    .expect(200)
    .expect((r) => expect(r.text).not.toContain('Product'))
  await status('suspended').expect(200)
  await get('billing').expect(404)
  expect(await processTenant({ name: 'assess', data: { tenantId: id } })).toBe('inactive')
  await status('active').expect(200)
  await get('billing').expect(200)
})
it.skipIf(!process.env.TEST_REDIS_URL)(
  'runs BullMQ across two instances and relays authorized live updates',
  async () => {
    const url = process.env.TEST_REDIS_URL
    if (new URL(url).hostname !== '127.0.0.1') throw Error('Loopback only')
    const nodes = [],
      clients = []
    try {
      for (let n = 0; n < 2; n++) {
        const jobs = await startProcessing(url)
        const server = createServer(app),
          live = attachLive(server, jobs.redis)
        nodes.push({ jobs, live, server, stop: watchChanges(live) })
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      }
      app.locals.live = nodes[0].live
      const { jobs, server } = nodes[1]
      expect((await jobs.health()).workers).toBeGreaterThanOrEqual(2)
      expect(await jobs.queue.getJobSchedulers()).toHaveLength(1)
      const invalid = await jobs.queue.add('assess', { tenantId: id, projectId: randomUUID() })
      await vi.waitFor(async () => expect(await invalid.getState()).toBe('failed'), {
        timeout: 8000,
      })
      const job = await jobs.queue.add('assess', { tenantId: id }, { jobId: 'check' })
      await jobs.queue.add('assess', { tenantId: id }, { jobId: 'check' })
      await vi.waitFor(async () => expect(await job.getState()).toBe('completed'), {
        timeout: 8000,
      })
      await db.billing.update({}, { status: 'past_due' })
      stripe.subscriptions.retrieve.mockRejectedValueOnce(Error('Transient provider failure'))
      const retry = await jobs.queue.add('reconcile', { tenantId: id }, { jobId: 'retry-test' })
      await vi.waitFor(async () => expect(await retry.getState()).toBe('completed'), {
        timeout: 8000,
      })
      expect((await jobs.queue.getJob(retry.id)).attemptsMade).toBe(2)
      expect((await get('billing')).body.data.plan).toBe('Pro')
      function start(token) {
        const socket = io('http://127.0.0.1:' + server.address().port, {
          auth: { workspace: 'cedar', token },
          transports: ['websocket'],
          extraHeaders: { Origin: env.CLIENT_URL },
          reconnection: false,
        })
        clients.push(socket)
        return socket
      }
      function wait(socket, event) {
        return new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(Error('Missing ' + event)), 5000)
          socket.once(event, () => {
            clearTimeout(t)
            resolve()
          })
        })
      }
      await wait(start(''), 'connect_error')
      const client = start(users.staff.accessToken)
      await wait(client, 'connect')
      await Promise.all([
        wait(client, 'task.created'),
        wait(client, 'notification.created'),
        post('tasks', {
          title: 'Live change',
          projectId: project,
          assigneeId: users.staff.user._id,
        }).expect(201),
      ])
      await Promise.all([wait(client, 'disconnect'), status('suspended').expect(200)])
      await wait(start(users.staff.accessToken), 'connect_error')
      await status('active').expect(200)
      await wait(client.connect(), 'connect')
    } finally {
      clients.forEach((c) => c.close())
      delete app.locals.live
      for (const n of nodes) {
        await n.stop()
        await n.live.close()
        await n.jobs.stop()
      }
    }
  },
  35000,
)
