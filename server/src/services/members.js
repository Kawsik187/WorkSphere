import { sendNotice } from './notifications.js'
import bcrypt from 'bcrypt'
import { transaction, Tenant, User } from '../models/index.js'
import { env, hash, random } from '../config/index.js'
import { reject } from '../utils/http.js'
import { mail } from './mail.js'
import { audit, conflict, missing, resolve, mutate } from './tenants.js'

const pending = { status: 'pending' }
import { enforce } from './entitlements.js'
const available = (db) => enforce(db, 'members')
export const invitations = (ctx) =>
  ctx.db.invitations.list(pending, 'email role expiresAt createdAt')
export async function invite(ctx, data, id) {
  const token = random()
  const sent = await mutate(ctx, 'members.manage', async (current) => {
    const { db, user, tenant } = current
    await available(db)
    let { email, role } = data
    if (id) {
      const original = await db.invitations.one({ _id: id, ...pending })
      if (!original) missing()
      ;({ email, role } = original)
    } else if (await db.invitations.one({ email, ...pending }))
      conflict('Invitation already pending. Resend it from Team.')
    if (email === user.email) conflict('You already belong to this workspace.')
    const account = await User.findOne({ email }, '_id')
    if (account && (await db.members.one({ userId: account.id, status: 'active' })))
      conflict('This person is already a member.')
    const values = {
      email,
      role,
      ...pending,
      tokenHash: hash(token),
      invitedBy: user._id,
      expiresAt: new Date(Date.now() + 7 * 86400000),
    }
    const row = id
      ? await db.invitations.update({ _id: id }, values)
      : await db.invitations.create(values)
    await audit(current, id ? 'invitation.resent' : 'invitation.created', 'invitation', row._id)
    return { email, role, name: tenant.name, slug: tenant.slug }
  })
  const delivery = await mail(
    sent.email,
    'WorkSphere invitation',
    'You have been invited to ' +
      sent.name +
      ' as ' +
      sent.role +
      '. Sign in with this email within 7 days.\n' +
      env.CLIENT_URL +
      '/invite/' +
      sent.slug +
      '#' +
      token,
  )
  if (delivery === false)
    reject(503, 'Invitation saved. Email delivery failed. Resend from Team.', 'MAIL_FAILED')
  return { email: sent.email, role: sent.role }
}
export async function cancel(ctx, data, id) {
  if (!(await ctx.db.invitations.update({ _id: id, ...pending }, { status: 'cancelled' })))
    missing()
  await audit(ctx, 'invitation.cancelled', 'invitation', id)
}
export function accept(user, slug, token) {
  return transaction(async () => {
    const ctx = await resolve(user, slug, true, true)
    if (!ctx) missing()
    const { db, tenant, member } = ctx
    const row = await db.invitations.one({
      tokenHash: hash(token),
      ...pending,
      email: user.email,
      expiresAt: { $gt: new Date() },
    })
    if (!row)
      reject(400, 'Invitation invalid or expired. Check your signed-in email.', 'INVALID_INVITE')
    if (member) conflict('Already a member.')
    await available(db)
    const existing = await db.members.one({ userId: user._id })
    if (existing && existing.status !== 'removed') reject(403, 'Membership unavailable.')
    const values = { userId: user._id, status: 'active', joinedAt: new Date(), role: row.role }
    const joined = existing
      ? await db.members.update({ _id: existing._id }, values)
      : await db.members.create(values)
    await db.invitations.update({ _id: row._id }, { status: 'accepted' })
    await User.updateOne({ _id: user._id }, { $addToSet: { workspaceIds: tenant._id } })
    await sendNotice(ctx, {
      userId: row.invitedBy,
      type: 'invitation',
      priority: 'Important',
      title: 'Workspace invitation accepted',
      deduplicationKey: 'joined:' + row._id,
    })
    await audit(ctx, 'invitation.accepted', 'membership', joined._id, { role: row.role })
    return { slug, role: row.role }
  })
}
async function target(ctx, id) {
  const m = await ctx.db.members.one({ _id: id, status: 'active' })
  if (!m) missing()
  if (m.role === 'Owner' || m.userId === ctx.tenant.ownerId) conflict('Transfer ownership first.')
  return m
}
export async function role(ctx, { role }, id) {
  const m = await target(ctx, id)
  if (m.role === 'Manager' && role === 'Employee')
    await ctx.db.projects.many({ managerId: m.userId }, { $unset: { managerId: 1 } })
  await ctx.db.members.update({ _id: id }, { role })
  await audit(ctx, 'member.role', 'membership', id, { from: m.role, to: role })
  return { role }
}
export async function remove(ctx, data, id) {
  const m = await target(ctx, id)
  const { db, tenant } = ctx
  await db.members.update({ _id: id }, { status: 'removed' })
  await db.projects.many({ memberIds: m.userId }, { $pull: { memberIds: m.userId } })
  await db.projects.many({ managerId: m.userId }, { $unset: { managerId: 1 } })
  await db.tasks.many(
    { assigneeId: m.userId, status: { $ne: 'Completed' } },
    { $unset: { assigneeId: 1 }, $inc: { version: 1 } },
  )
  await User.updateOne({ _id: m.userId }, { $pull: { workspaceIds: tenant._id } })
  await audit(ctx, 'member.removed', 'membership', id)
}
export async function reauthenticate(ctx, password) {
  const user = await User.findOne({ _id: ctx.user._id, status: 'active' }, 'passwordHash')
  if (!user || !(await bcrypt.compare(password, user.passwordHash)))
    reject(403, 'Incorrect password.', 'REAUTH_REQUIRED')
}
export async function transfer(ctx, { memberId }) {
  const m = await target(ctx, memberId)
  if (!(await User.exists({ _id: m.userId, status: 'active', isEmailVerified: true })))
    conflict('Select an active verified account.')
  await ctx.db.members.update({ _id: ctx.member._id }, { role: 'Manager' })
  await ctx.db.members.update({ _id: m._id }, { role: 'Owner' })
  await Tenant.updateOne({ _id: ctx.tenant._id }, { ownerId: m.userId, 'settings.step': 4 })
  await ctx.db.invitations.many(pending, { status: 'cancelled' })
  await audit(ctx, 'ownership.transferred', 'membership', m._id)
}
export async function close(ctx) {
  const id = ctx.tenant._id
  await Tenant.updateOne({ _id: id }, { status: 'deleted' })
  await User.updateMany({ workspaceIds: id }, { $pull: { workspaceIds: id } })
  await ctx.db.invitations.many(pending, { status: 'cancelled' })
  await audit(ctx, 'workspace.deleted', 'workspace', id)
}
