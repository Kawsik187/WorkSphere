import { it, expect, beforeAll, afterAll, vi } from 'vitest'
import nodemailer from 'nodemailer'
import request from 'supertest'
import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
import { readdir, readFile, unlink } from 'node:fs/promises'
import { app } from '../../src/app.js'
import { connect, Session, Token, Event, User } from '../../src/models/index.js'
import { env, hash } from '../../src/config/index.js'
import jwt from 'jsonwebtoken'
const db = 'ws_test_' + randomUUID()
const root = '/api/v1/auth/'
const api = request(app)
const headers = { Origin: env.CLIENT_URL, 'X-WorkSphere': '1' }
const email = db + '@example.org',
  password = 'Correct password 123'
const send = (path, data = {}, cookie = '', access = '') =>
  api
    .post(root + path)
    .set(headers)
    .set('Cookie', cookie)
    .set('Authorization', 'Bearer ' + access)
    .send(data)
const get = (path, access) => api.get(root + path).set('Authorization', 'Bearer ' + access)
const cookie = (r) => r.headers['set-cookie'][0].split(';')[0]
const link = async (type, exclude) => {
  for (const file of await readdir('.local/mail')) {
    const message = await readFile('.local/mail/' + file, 'utf8')
    if (
      message.startsWith(email + '\n') &&
      message.includes(type + '#') &&
      !message.endsWith(exclude)
    )
      return message.split('#').pop()
  }
  throw Error('No message')
}
beforeAll(async () => {
  if (env.SMTP_HOST || !env.MONGODB_URI.startsWith('mongodb://127.0.0.1:27081/'))
    throw Error('Run with local defaults')
  await connect('mongodb://127.0.0.1:27081/' + db + '?replicaSet=rs0')
})
afterAll(async () => {
  if (mongoose.connection.name === db) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
  for (const f of await readdir('.local/mail').catch(() => []))
    if ((await readFile('.local/mail/' + f, 'utf8')).startsWith(email + '\n'))
      await unlink('.local/mail/' + f)
})
it('reports liveness and readiness', async () => {
  for (const p of ['health', 'ready']) await api.get('/api/v1/' + p).expect(200)
})
it('withdraws readiness during worker failure and shutdown while remaining live', async () => {
  try {
    app.locals.jobs = { redis: {}, ready: () => false }
    await api.get('/api/v1/ready').expect(503)
    app.locals.jobs.ready = () => true
    await api.get('/api/v1/ready').expect(200)
    app.locals.draining = true
    await api.get('/api/v1/ready').expect(503)
    await api.get('/api/v1/health').expect(200)
  } finally {
    delete app.locals.jobs
    delete app.locals.draining
  }
})
it('keeps responses private and refuses oversized JSON before authentication', async () => {
  await api
    .get(root + 'me')
    .expect('Cache-Control', 'no-store')
    .expect('X-Content-Type-Options', 'nosniff')
    .expect(401)
  const marker = 'private-body-'.repeat(3000)
  const result = await send('login', { password: marker }).expect(413)
  expect(result.text).not.toContain('private-body')
  expect(result.body.errorCode).toBe('BAD_REQUEST')
})
it('rejects unknown origins, missing CSRF header and structured credentials', async () => {
  await api
    .post(root + 'logout')
    .set(headers)
    .set('Origin', 'https://invalid.test')
    .send({})
    .expect(403)
  await api
    .post(root + 'refresh')
    .set('Origin', env.CLIENT_URL)
    .send({})
    .expect(403)
  await send('login', { email: { $ne: null }, password }).expect(400)
  await send('register', { name: 'Raj', email, password, globalRole: 'Admin' }).expect(400)
  await send('register', { name: 'Raj', email, password: 'weak' }).expect(400)
  await get('me', '').expect(401)
})
let first, access
it('registers once, uses bcrypt and only exposes safe fields', async () => {
  first = await send('register', { email: email.toUpperCase(), password, name: 'Raj' }).expect(201)
  access = first.body.data.accessToken
  expect(first.headers['set-cookie'][0]).toMatch(/HttpOnly; SameSite=Strict/)
  expect(first.body.data.user.email).toBe(email)
  expect(first.body.data.verificationSent).toBe(true)
  expect(first.text).not.toMatch(/password|refreshToken|tokenHash/i)
  expect((await User.findOne({ email })).passwordHash).toMatch(/^\$2/)
  await get('me', access).expect(200)
  await send('register', { email, password, name: 'Raj' }).expect(409)
  await send('login', { email, password: 'bad' }).expect(401)
  expect(await Event.countDocuments({ action: 'login.failed' })).toBe(1)
})
it('verifies using a hashed one-time token', async () => {
  const token = await link('verify-email')
  await Token.updateOne({ digest: hash(token) }, { expires: new Date(0) })
  await send('verify-email', { token }).expect(400)
  await send('resend-verification', {}, '', access).expect(200)
  const replacement = await link('verify-email', token)
  expect(await Token.exists({ digest: hash(replacement) })).toBeTruthy()
  await send('verify-email', { token: replacement }).expect(200)
  await send('verify-email', { token: replacement }).expect(400)
  await send('verify-email', { token }).expect(400)
  expect((await get('me', access)).body.data.isEmailVerified).toBe(true)
  const already = await send('resend-verification', {}, '', access).expect(200)
  expect(already.body.data.verified).toBe(true)
})
it('rejects expired access and refresh tokens', async () => {
  for (const refresh of [true, false]) {
    const expired = jwt.sign(
      { sid: 'test' },
      refresh ? env.JWT_REFRESH_SECRET : env.JWT_ACCESS_SECRET,
      { issuer: 'worksphere', audience: refresh ? 'refresh' : 'access', expiresIn: -10 },
    )
    if (refresh) await send('refresh', {}, 'ws_refresh=' + expired).expect(401)
    else await get('me', expired).expect(401)
  }
})
it('rotates and revokes a replayed session', async () => {
  const second = await send('refresh', {}, cookie(first)).expect(200)
  expect(cookie(second)).not.toBe(cookie(first))
  await send('refresh', {}, cookie(first)).expect(401)
  await get('me', second.body.data.accessToken).expect(401)
  await send('refresh', {}, cookie(second)).expect(401)
})
it('lists only caller sessions, revokes and logs out immediately', async () => {
  const a = await send('login', { email, password }).expect(200)
  const b = await send('login', { email, password }).expect(200)
  const bearer = 'Bearer ' + a.body.data.accessToken
  const result = await get('sessions', a.body.data.accessToken).expect(200)
  expect(result.text).not.toContain('digest')
  expect(result.body.data).toHaveLength(2)
  const other = result.body.data.find((s) => !s.current)
  await api
    .delete(root + 'sessions/' + other._id)
    .set(headers)
    .set('Authorization', bearer)
    .send({})
    .expect(200)
  await get('me', b.body.data.accessToken).expect(401)
  await api
    .patch(root + 'me')
    .set(headers)
    .set('Authorization', bearer)
    .send({ name: 'Raj Kumar', theme: 'dark', bio: 'Hello', timezone: 'UTC' })
    .expect(200)
  await send('logout', {}, cookie(a)).expect(200)
  await get('me', a.body.data.accessToken).expect(401)
})
it('resets a password once and invalidates all sessions', async () => {
  await send('login', { email, password }).expect(200)
  await send('forgot-password', { email }).expect(200)
  const token = await link('reset-password')
  const updated = password + '!'
  await send('reset-password', { token, password: updated }).expect(200)
  await send('reset-password', { token, password: updated }).expect(400)
  expect(await Session.countDocuments()).toBe(0)
  await send('login', { email, password }).expect(401)
  const a = await send('login', { email, password: updated }).expect(200)
  await send(
    'change-password',
    { currentPassword: updated, password },
    '',
    a.body.data.accessToken,
  ).expect(200)
  await get('me', a.body.data.accessToken).expect(401)
})
it('isolates sessions by owner and rejects inactive accounts', async () => {
  const a = await send('login', { email, password }).expect(200)
  const other = await Session.create({
    userId: randomUUID(),
    digest: hash(randomUUID()),
    expires: new Date(Date.now() + 60000),
  })
  await api
    .delete(root + 'sessions/' + other.id)
    .set(headers)
    .set('Authorization', 'Bearer ' + a.body.data.accessToken)
    .send({})
    .expect(404)
  expect((await get('sessions', a.body.data.accessToken)).body.data).toHaveLength(1)
  await User.updateOne({ email }, { status: 'suspended' })
  await get('me', a.body.data.accessToken).expect(401)
  await send('refresh', {}, cookie(a)).expect(401)
})
it('keeps registration unverified and reports rejected SMTP instead of claiming delivery', async () => {
  const sendMail = vi.fn().mockRejectedValue(
    Object.assign(Error('Private diagnostic'), {
      code: 'EAUTH',
      responseCode: 535,
    }),
  )
  const mock = vi.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail })
  const original = env.SMTP_HOST
  env.SMTP_HOST = 'localhost'
  try {
    const result = await send('register', {
      name: 'Test User',
      email: 'failure@example.org',
      password,
    }).expect(201)
    const data = result.body.data
    expect(data.verificationSent).toBe(false)
    expect(data.user.isEmailVerified).toBe(false)
    const retry = await send('resend-verification', {}, '', data.accessToken).expect(503)
    expect(retry.body.errorCode).toBe('MAIL_UNAVAILABLE')
    expect(retry.text).not.toContain('Private diagnostic')
    expect(sendMail).toHaveBeenCalledTimes(2)
  } finally {
    env.SMTP_HOST = original
    mock.mockRestore()
  }
})
it('updates and validates profile dateOfBirth and phone number', async () => {
  const reg = await send('register', {
    name: 'Profile User',
    email: 'profile-' + db + '@example.org',
    password,
  }).expect(201)
  const token = reg.body.data.accessToken
  await api
    .patch(root + 'me')
    .set(headers)
    .set('Authorization', 'Bearer ' + token)
    .send({
      name: 'Profile User',
      bio: 'QA lead',
      dateOfBirth: '2099-01-01',
      phone: '+1 555-0199',
      theme: 'dark',
      timezone: 'UTC',
    })
    .expect(400)
  await api
    .patch(root + 'me')
    .set(headers)
    .set('Authorization', 'Bearer ' + token)
    .send({
      name: 'Profile User',
      bio: 'QA lead',
      dateOfBirth: '1995-05-15',
      phone: 'invalid<script>',
      theme: 'dark',
      timezone: 'UTC',
    })
    .expect(400)
  const saved = await api
    .patch(root + 'me')
    .set(headers)
    .set('Authorization', 'Bearer ' + token)
    .send({
      name: 'Profile User',
      bio: 'QA lead',
      dateOfBirth: '1995-05-15',
      phone: '+1 555-0199',
      theme: 'dark',
      timezone: 'UTC',
    })
    .expect(200)
  expect(saved.body.data).toMatchObject({
    email: 'profile-' + db + '@example.org',
    dateOfBirth: '1995-05-15',
    phone: '+1 555-0199',
  })
})
it('returns a consistent throttle response', async () => {
  for (let i = 0; i < 15; i++) await send('login', {})
  const result = await send('login', {}).expect(429)
  expect(result.body.errorCode).toBe('RATE_LIMIT')
})
