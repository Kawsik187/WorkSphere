import { Server } from 'socket.io'
import { env, log } from '../config/index.js'
import { authorize } from '../services/auth.js'
import { resolve } from '../services/tenants.js'
import { slug } from '../validators/tenants.js'
import { visibleProjects } from '../policies/access.js'

export function attachLive(server) {
  const io = new Server(server, {
    transports: ['websocket'],
    allowRequest: (req, done) => done(null, req.headers.origin === env.CLIENT_URL),
    maxHttpBufferSize: 8192,
  })
  io.use(async (socket, next) => {
    try {
      const { token, workspace } = socket.handshake.auth
      const { user } = await authorize(token)
      const ctx = await resolve(user, slug.parse(workspace))
      if (!ctx || !user.isEmailVerified) throw Error()
      socket.data = { tenantId: ctx.tenant._id, userId: user._id, workspace, token }
      next()
    } catch {
      next(new Error('Session unavailable'))
    }
  })
  io.on('connection', (s) => s.join(s.data.tenantId))
  return io
}
// Only emit invalidations. Recheck the session, tenant and project after commit.
export async function publish(io, ctx, event, projectId) {
  if (!io) return
  const sockets = await io.in(ctx.tenant._id).fetchSockets()
  await Promise.all(
    sockets.map(async (socket) => {
      try {
        const { user } = await authorize(socket.data.token)
        const current = await resolve(user, socket.data.workspace)
        if (!current || current.tenant._id !== ctx.tenant._id) return socket.disconnect(true)
        if (
          projectId &&
          !(await current.db.projects.one({ _id: projectId, ...visibleProjects(user._id) }, '_id'))
        )
          return
        socket.emit(event)
      } catch {
        socket.disconnect(true)
      }
    }),
  )
}
export function notify(req, event, projectId) {
  publish(req.app.locals.live, req.workspace, event, projectId).catch(() =>
    log.warn('Live refresh failed'),
  )
}
