import { rateLimit } from 'express-rate-limit'
import { resolve, denied } from '../services/tenants.js'
import { slug } from '../validators/tenants.js'
import { reject } from '../utils/http.js'
export const throttle = (limit, keyGenerator) =>
  rateLimit({
    windowMs: 60000,
    limit,
    keyGenerator,
    standardHeaders: true,
    legacyHeaders: false,
    handler: () => reject(429, 'Please try again later.', 'RATE_LIMIT'),
  })
export async function tenant(req, res, next) {
  const { user } = req.auth
  const name = slug.parse(req.params.slug)
  req.workspace = await resolve(user, name)
  if (!req.workspace) return denied(user, name)
  next()
}
