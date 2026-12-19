import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import ms from 'ms'
import { env, prod } from '../config/index.js'
import { authenticated } from '../middleware/auth.js'
import * as auth from '../services/auth.js'
import { schemas } from '../validators/auth.js'
import { ok, reject } from '../utils/http.js'

export const router = Router()
const cookie = { httpOnly: true, secure: prod, sameSite: 'strict', path: '/api/v1/auth' }
const refresh = (req) =>
  req.headers.cookie
    ?.split(/;\s*/)
    .find((c) => c.startsWith('ws_refresh='))
    ?.slice(11)
const limiter = (limit) =>
  rateLimit({
    windowMs: 900000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: () => reject(429, 'Too many attempts. Try again later.', 'RATE_LIMIT'),
  })
const attempts = limiter(15),
  emails = limiter(10),
  sessionOps = limiter(60)
function session(res, { refreshToken, ...data }, code) {
  res.cookie('ws_refresh', refreshToken, { ...cookie, maxAge: ms(env.REFRESH_TOKEN_EXPIRY) })
  ok(res, data, 'Signed in', code)
}
for (const action of ['login', 'register'])
  router.post('/' + action, attempts, async (req, res) => {
    session(
      res,
      await auth[action](schemas[action].parse(req.body), req.get('user-agent')?.slice(0, 256)),
      action === 'register' ? 201 : 200,
    )
  })
router.post('/refresh', sessionOps, async (req, res) =>
  session(res, await auth.rotate(refresh(req))),
)
router.post('/logout', sessionOps, async (req, res) => {
  await auth.logout(refresh(req))
  res.clearCookie('ws_refresh', cookie)
  ok(res)
})
router.post('/forgot-password', emails, async (req, res) => {
  await auth.forgot(schemas.forgot.parse(req.body))
  ok(res, null, 'If the account exists, a reset link has been sent.')
})
for (const [path, schema] of [
  ['verify-email', 'verify'],
  ['reset-password', 'reset'],
])
  router.post('/' + path, emails, async (req, res) => {
    await auth.consume(schemas[schema].parse(req.body))
    ok(res)
  })
router.use(authenticated)
router.get('/me', (req, res) => ok(res, req.auth.user))
router.patch('/me', async (req, res) =>
  ok(res, await auth.profile(req.auth.user._id, schemas.profile.parse(req.body))),
)
router.post('/resend-verification', emails, async (req, res) => {
  ok(res, await auth.resend(req.auth.user))
})
router.post('/change-password', attempts, async (req, res) => {
  await auth.change(req.auth.user._id, schemas.change.parse(req.body))
  res.clearCookie('ws_refresh', cookie)
  ok(res)
})
router.get('/sessions', async (req, res) =>
  ok(res, await auth.sessions(req.auth.user._id, req.auth.sid)),
)
router.delete('/sessions/:id', async (req, res) => {
  await auth.revoke(req.auth.user._id, schemas.id.parse(req.params.id))
  ok(res)
})
