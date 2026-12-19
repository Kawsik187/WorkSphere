import { security } from './notifications.js'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcrypt'
import ms from 'ms'
import { randomUUID } from 'node:crypto'
import { User, Token, Session, Event, transaction } from '../models/index.js'
import { env, random, hash } from '../config/index.js'
import { mail } from './mail.js'
import { reject } from '../utils/http.js'

const safe = 'name email bio dateOfBirth phone preferences isEmailVerified globalRole createdAt lastLoginAt'
const dummy = bcrypt.hashSync(random(), 12)
const expires = () => new Date(Date.now() + ms(env.REFRESH_TOKEN_EXPIRY))
export async function record(action, actorId, severity = 'info') {
  const event = await Event.create({ action, actorId, severity })
  if (
    actorId &&
    ['password.changed', 'reset-password', 'refresh.rejected', 'session.revoked'].includes(action)
  )
    await security(event)
  return event
}
const invalid = () => reject(401, 'Please sign in again.', 'INVALID_SESSION')
function claims(token, refresh = false) {
  try {
    return jwt.verify(token, refresh ? env.JWT_REFRESH_SECRET : env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: 'worksphere',
      audience: refresh ? 'refresh' : 'access',
    })
  } catch {
    invalid()
  }
}
function sign(userId, sid, refresh = false) {
  return jwt.sign({ sid }, refresh ? env.JWT_REFRESH_SECRET : env.JWT_ACCESS_SECRET, {
    subject: userId,
    issuer: 'worksphere',
    audience: refresh ? 'refresh' : 'access',
    jwtid: random(),
    expiresIn: refresh ? env.REFRESH_TOKEN_EXPIRY : env.ACCESS_TOKEN_EXPIRY,
  })
}
export async function authorize(token) {
  const { sub, sid, exp } = claims(token)
  if (!(await Session.exists({ _id: sid, userId: sub, expires: { $gt: new Date() } }))) invalid()
  const user = await User.findOne({ _id: sub, status: 'active' }, safe).lean()
  if (!user) invalid()
  return { user, sid, exp }
}
async function issue(userId, sid, refreshToken) {
  const user = await User.findOne({ _id: userId, status: 'active' }, safe).lean()
  if (!user) invalid()
  return { user, refreshToken, accessToken: sign(userId, sid) }
}
export async function rotate(token) {
  const { sub, sid } = claims(token, true)
  const next = sign(sub, sid, true)
  const session = await Session.findOneAndUpdate(
    { _id: sid, userId: sub, digest: hash(token), expires: { $gt: new Date() } },
    { digest: hash(next), expires: expires() },
  )
  if (!session) {
    await Session.deleteOne({ _id: sid, userId: sub })
    await record('refresh.rejected', sub, 'warning')
    invalid()
  }
  return issue(sub, sid, next)
}
export async function logout(token) {
  if (!token) return
  let payload
  try {
    payload = claims(token, true)
  } catch {
    return
  }
  await Session.deleteOne({ _id: payload.sid, userId: payload.sub })
  await record('logout', payload.sub)
}
async function link(user, type) {
  const token = random(),
    verify = type === 'verify-email'
  const ttl = verify ? 1440 : 30
  await transaction(async () => {
    await User.updateOne({ _id: user._id }, { $currentDate: { updatedAt: true } })
    await Token.deleteMany({ userId: user._id, type })
    await Token.create({
      type,
      userId: user._id,
      digest: hash(token),
      expires: new Date(Date.now() + ttl * 60000),
    })
  })
  return mail(
    user.email,
    verify ? 'Verify your WorkSphere email' : 'Reset your WorkSphere password',
    (verify ? 'Confirm your email within 24 hours' : 'Choose a new password within 30 minutes') +
      '\n' +
      env.CLIENT_URL +
      '/' +
      type +
      '#' +
      token,
  )
}
export async function register({ name, email, password }, agent) {
  const passwordHash = await bcrypt.hash(password, 12)
  const user = await User.create({
    name,
    email,
    passwordHash,
    isEmailVerified: false,
    globalRole: 'User',
  })
  await record('registered', user.id)
  const delivery = await link(user, 'verify-email')
  return { ...(await start(user, agent)), verificationSent: delivery !== false }
}
async function start(user, agent) {
  const sid = randomUUID(),
    refreshToken = sign(user.id, sid, true)
  await transaction(async () => {
    if (
      !(
        await User.updateOne(
          { _id: user.id, status: 'active', passwordHash: user.passwordHash },
          { lastLoginAt: new Date() },
        )
      ).matchedCount
    )
      invalid()
    await Session.create({
      _id: sid,
      userId: user.id,
      digest: hash(refreshToken),
      expires: expires(),
      agent,
    })
    await record('login', user.id)
  })
  return issue(user.id, sid, refreshToken)
}
export async function login({ email, password }, agent) {
  const user = await User.findOne({ email })
  if (!(await bcrypt.compare(password, user?.passwordHash || dummy)) || user?.status !== 'active') {
    await record('login.failed', user?.id, 'warning')
    reject(401, 'Incorrect email or password.', 'LOGIN_FAILED')
  }
  return start(user, agent)
}
export async function forgot({ email }) {
  const user = await User.findOne({ email, status: 'active' })
  if (user) await link(user, 'reset-password')
}
export async function resend(user) {
  if (user.isEmailVerified) return { verified: true }
  if ((await link(user, 'verify-email')) === false)
    reject(503, 'Unable to send verification email. Please try again later.', 'MAIL_UNAVAILABLE')
  return { verified: false }
}
export async function consume({ token, password }) {
  const type = password ? 'reset-password' : 'verify-email'
  const digest = hash(token)
  const passwordHash = password && (await bcrypt.hash(password, 12))
  const user = await transaction(async () => {
    const entry = await Token.findOneAndDelete({ type, digest, expires: { $gt: new Date() } })
    if (!entry) reject(400, 'This link is invalid or expired. Request a new one.', 'INVALID_LINK')
    const account = await User.findOneAndUpdate(
      { _id: entry.userId, status: 'active' },
      password ? { passwordHash } : { isEmailVerified: true },
    )
    if (!account) invalid()
    if (password) await Session.deleteMany({ userId: account.id })
    await record(type, account.id)
    return account
  })
  if (!password)
    await mail(
      user.email,
      'Welcome to WorkSphere',
      'Your email is verified. Open your account at ' + env.CLIENT_URL + '/app',
    )
}
export async function change(userId, { currentPassword, password }) {
  const user = await User.findById(userId)
  if (!(await bcrypt.compare(currentPassword, user.passwordHash)))
    reject(400, 'Current password is incorrect.')
  const passwordHash = await bcrypt.hash(password, 12)
  await transaction(async () => {
    if (
      !(await User.updateOne({ _id: userId, passwordHash: user.passwordHash }, { passwordHash }))
        .matchedCount
    )
      invalid()
    await Token.deleteMany({ userId, type: 'reset-password' })
    await Session.deleteMany({ userId })
    await record('password.changed', userId)
  })
}
export async function profile(userId, { name, bio, dateOfBirth, phone, theme, timezone }) {
  return User.findByIdAndUpdate(
    userId,
    {
      name,
      bio,
      ...(dateOfBirth !== undefined && { dateOfBirth: dateOfBirth || null }),
      ...(phone !== undefined && { phone: phone || null }),
      'preferences.theme': theme,
      'preferences.timezone': timezone,
    },
    { returnDocument: 'after' },
  ).select(safe)
}
export async function sessions(userId, sid) {
  const rows = await Session.find(
    { userId, expires: { $gt: new Date() } },
    'agent createdAt updatedAt expires',
  )
    .sort({ updatedAt: -1 })
    .lean()
  return rows.map((s) => ({ ...s, current: s._id === sid }))
}
export async function revoke(userId, _id) {
  if (!(await Session.deleteOne({ _id, userId })).deletedCount) reject(404, 'Session not found.')
  await record('session.revoked', userId)
}
