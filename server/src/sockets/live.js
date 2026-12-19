import { Server } from 'socket.io'
import { createAdapter } from '@socket.io/redis-adapter'
import mongoose from 'mongoose'
import { env, log } from '../config/index.js'
import { authorize } from '../services/auth.js'
import { entitlement } from '../services/entitlements.js'
import { resolve } from '../services/tenants.js'
import { slug } from '../validators/tenants.js'
import { visibleProjects, permissions } from '../policies/access.js'
import { models, Tenant } from '../models/index.js'
const credentials = new WeakMap()
const room = (id) => 'tenant:' + id
const personal = (id, uid) => room(id) + ':user:' + uid
const fail = () => log.warn('Live refresh failed')
export function attachLive(server, redis) {
  const io = new Server(server, {
    transports: ['websocket'],
    allowRequest: (req, done) => done(null, req.headers.origin === env.CLIENT_URL),
    maxHttpBufferSize: 8192,
  })
  if (redis) {
    io.adapter(createAdapter(redis.pub, redis.sub, { key: redis.prefix + '-socket' }))
    io.on('workspace-change', (message) => deliver(io, message).catch(fail))
    io.distributed = true
  }
  io.use(async (socket, next) => {
    try {
      const { token, workspace } = socket.handshake.auth
      socket.handshake.auth = {}
      const { user, exp } = await authorize(token)
      const ctx = await resolve(user, slug.parse(workspace))
      if (!ctx || !user.isEmailVerified) throw Error()
      socket.data = { tenantId: ctx.tenant._id, userId: user._id, workspace, exp }
      credentials.set(socket, token)
      next()
    } catch {
      next(new Error('Session unavailable'))
    }
  })
  io.on('connection', (socket) => {
    const { tenantId, userId, exp } = socket.data
    socket.join([room(tenantId), personal(tenantId, userId)])
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, exp * 1000 - Date.now()))
    socket.once('disconnect', () => {
      clearTimeout(expiry)
      credentials.delete(socket)
    })
  })
  return io
}
// Redis relays only invalidation metadata. Credentials remain on the owning process.
async function deliver(io, { tenantId, event, projectId, userId, permission }) {
  const sockets = await io.local
    .in(userId ? personal(tenantId, userId) : room(tenantId))
    .fetchSockets()
  await Promise.all(
    sockets.map(async (socket) => {
      try {
        const { user } = await authorize(credentials.get(socket))
        const ctx = await resolve(user, socket.data.workspace)
        if (!ctx || ctx.tenant._id !== tenantId || !user.isEmailVerified)
          return socket.disconnect(true)
        if (permission && !permissions(ctx.member.role).includes(permission)) return
        if (
          permission === 'risks.read' &&
          !(await entitlement(ctx.db)).features.includes('Risk detection')
        )
          return
        if (
          projectId &&
          !(await ctx.db.projects.one({ _id: projectId, ...visibleProjects(user._id) }, '_id'))
        )
          return
        socket.emit(event)
      } catch {
        socket.disconnect(true)
      }
    }),
  )
}
export async function publish(io, ctx, event, projectId) {
  if (!io) return
  const change = { tenantId: ctx.tenant._id, event, projectId }
  if (io.distributed) io.serverSideEmit('workspace-change', change)
  await deliver(io, change)
}
export function notify(req, event, projectId) {
  req.app.locals.jobs?.schedule(req.workspace.tenant._id)
  publish(req.app.locals.live, req.workspace, event, projectId).catch(fail)
}

// Each API node tails committed writes and addresses only its local sockets.
export function watchChanges(io) {
  const names = Object.fromEntries(
    ['notifications', 'risks', 'billing', 'executions'].map((k) => [k, models[k].collection.name]),
  )
  const timers = new Map()
  let stream,
    closed = false,
    retry
  function emit(change, delay = 60) {
    const key = JSON.stringify(change)
    if (timers.has(key)) return
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key)
        deliver(io, change).catch(fail)
      }, delay),
    )
  }
  function receive(change) {
    const doc = change.fullDocument
    if (!doc) return
    const kind = change.ns.coll
    if (kind === Tenant.collection.name) {
      if (doc.status !== 'active') io.local.in(room(doc._id)).disconnectSockets(true)
      return
    }
    const { tenantId, userId, projectId, type } = doc
    if (!io.sockets.adapter.rooms.has(room(tenantId))) return
    if (kind === names.notifications) {
      if (!io.sockets.adapter.rooms.has(personal(tenantId, userId))) return
      const permission = ['risk', 'riskRule'].includes(type)
        ? 'risks.read'
        : type === 'billing'
          ? 'billing.manage'
          : undefined
      emit(
        {
          tenantId,
          userId,
          projectId,
          permission,
          event: doc.isRead ? 'notification.read' : 'notification.created',
        },
        Math.max(50, new Date(doc.deliverAt || 0) - Date.now()),
      )
    } else if (kind === names.billing) emit({ tenantId, event: 'subscription.updated' })
    else if (kind === names.risks)
      emit({ tenantId, projectId, permission: 'risks.read', event: 'risk.updated' })
    else if (kind === names.executions) emit({ tenantId, projectId, event: 'automation.executed' })
  }
  function start() {
    stream = mongoose.connection.db.watch(
      [
        {
          $match: {
            $or: [
              {
                'ns.coll': { $in: Object.values(names) },
                operationType: { $in: ['insert', 'update', 'replace'] },
              },
              {
                'ns.coll': Tenant.collection.name,
                'updateDescription.updatedFields.status': { $exists: true },
              },
            ],
          },
        },
      ],
      { fullDocument: 'updateLookup' },
    )
    stream.on('change', receive)
    stream.on('error', () => {
      log.warn('Live change feed unavailable. Retrying.')
      stream.close().catch(fail)
      if (!closed) retry = setTimeout(start, 3000)
    })
  }
  start()
  return async () => {
    closed = true
    clearTimeout(retry)
    for (const t of timers.values()) clearTimeout(t)
    await stream.close()
  }
}
