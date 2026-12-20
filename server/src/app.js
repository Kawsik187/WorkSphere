import { router as tenants } from './routes/tenants.js'
import { admin } from './routes/admin.js'
import { spec } from './docs/openapi.js'
import { fileURLToPath } from 'node:url'
import express from 'express'
import helmet from 'helmet'
import mongoose from 'mongoose'
import { z } from 'zod'
import { router } from './routes/auth.js'
import { env, log, plans } from './config/index.js'
import { ok, reject } from './utils/http.js'
import { webhook } from './services/billing.js'
export const app = express()
app.disable('x-powered-by')
app.set('trust proxy', env.TRUST_PROXY_HOPS)
app.use(helmet())
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
app.post(
  '/api/v1/webhooks/stripe',
  express.raw({ type: 'application/json', limit: '256kb' }),
  async (req, res) => ok(res, await webhook(req.body, req.get('stripe-signature'))),
)
app.use((req, res, next) => {
  const origin = req.get('origin')
  if (origin && origin !== env.CLIENT_URL) reject(403, 'Invalid origin.', 'ORIGIN')
  if (
    !['GET', 'HEAD'].includes(req.method) &&
    (!origin ||
      req.get('x-worksphere') !== '1' ||
      (!req.is('application/json') &&
        !(
          req.method === 'POST' &&
          /^\/api\/v1\/tenants\/[a-z0-9-]+\/tasks\/[a-f0-9-]+\/attachments$/.test(req.path) &&
          req.is('multipart/form-data')
        )))
  )
    reject(403, 'Invalid request source.', 'CSRF')
  next()
})
app.use((req, _res, next) => {
  if (
    process.env.DISABLE_UPLOADS === 'true' &&
    req.method === 'POST' &&
    /^\/api\/v1\/tenants\/[a-z0-9-]+\/tasks\/[a-f0-9-]+\/attachments$/.test(req.path)
  ) reject(503, 'Attachments are unavailable on this deployment.', 'UPLOADS_DISABLED')
  next()
})
app.use(express.json({ limit: '32kb' }))
app.get('/api/v1/openapi.json', (_req, res) => res.json(spec))
app.get('/api/v1/plans', (req, res) => ok(res, plans))
app.get('/api/v1/health', (req, res) => ok(res, { status: 'up' }))
app.get('/api/v1/ready', async (req, res) => {
  const jobs = app.locals.jobs
  if (app.locals.draining || (jobs?.redis && !jobs.ready()))
    reject(503, 'Service unavailable.')
  if (mongoose.connection.readyState !== 1) reject(503, 'Database unavailable.')
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 }, { timeoutMS: 2500 })
    if (!hello.isWritablePrimary) throw Error()
  } catch {
    reject(503, 'Database unavailable.')
  }
  ok(res, { status: 'ready' })
})
app.use('/api/v1/auth', router)
app.use('/api/v1/tenants', tenants)
app.use('/api/v1/admin', admin)
// Render terminates TLS and serves the built client and API at one origin.
if (process.env.SERVE_CLIENT === 'true') {
  const clientDir = fileURLToPath(new URL('../../client/dist/', import.meta.url))
  const indexFile = fileURLToPath(new URL('../../client/dist/index.html', import.meta.url))
  app.use(express.static(clientDir, { index: false, dotfiles: 'deny' }))
  // Keep missing API, WebSocket and asset routes out of SPA navigation.
  app.get(/^\/(?!api(?:\/|$)|socket\.io(?:\/|$)|assets(?:\/|$)).*/, (_req, res) =>
    res.sendFile(indexFile),
  )
}
app.use(() => reject(404, 'Page not found.', 'NOT_FOUND'))
app.use((err, req, res, _next) => {
  let { status = 500, message, errorCode = 'INTERNAL_ERROR' } = err
  let fieldErrors
  if (err instanceof z.ZodError) {
    status = 400
    message = 'Check the highlighted fields.'
    fieldErrors = z.flattenError(err).fieldErrors
    errorCode = 'VALIDATION'
  } else if (err.code === 11000) {
    status = 409
    message =
      req.path === '/api/v1/auth/register'
        ? 'That email is already registered.'
        : 'This record already exists.'
    errorCode = 'CONFLICT'
  } else if (!err.errorCode) {
    message = status >= 500 ? 'Service unavailable. Try again shortly.' : 'Invalid request.'
    errorCode = status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST'
  }
  if (status >= 500) log.error({ status, type: err.name }, 'Request failed')
  if (status === 403) log.warn({ errorCode }, 'Rejected request')
  res.status(status).json({ success: false, message, errorCode, fieldErrors })
})
