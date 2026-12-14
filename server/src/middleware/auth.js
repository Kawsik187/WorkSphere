import { authorize } from '../services/auth.js'
export async function authenticated(req, res, next) {
  const token = req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
  req.auth = await authorize(token)
  next()
}
