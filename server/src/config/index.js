import 'dotenv/config'
import { randomBytes, createHash } from 'node:crypto'
import { z } from 'zod'
import ms from 'ms'
import pino from 'pino'
export const log = pino(),
  random = () => randomBytes(32).toString('hex'),
  hash = (x) => createHash('sha256').update(x).digest('hex')
export const prod = process.env.NODE_ENV === 'production'
const key = z.string().min(32)
const parsed = z
  .object({
    PORT: z.coerce.number().int().positive().default(4100),
    CLIENT_URL: z.url().default('http://localhost:5173'),
    MONGODB_URI: z
      .string()
      .regex(/^mongodb(\+srv)?:\/\//)
      .default('mongodb://127.0.0.1:27081/worksphere?replicaSet=rs0'),
    JWT_ACCESS_SECRET: prod ? key : key.default(random),
    JWT_REFRESH_SECRET: prod ? key : key.default(random),
    ACCESS_TOKEN_EXPIRY: z.string().default('15m'),
    REFRESH_TOKEN_EXPIRY: z.string().default('14d'),
    MAX_TENANT_STORAGE: z.coerce.number().positive().default(104857600),
    MAX_UPLOAD_SIZE: z.coerce.number().positive().default(5242880),
    UPLOAD_DIRECTORY: z.string().default('.local/uploads'),
    STORAGE_DRIVER: z.literal('local').default('local'),
    STRIPE_SECRET_KEY: z.string().startsWith('sk_test_').optional(),
  })
  .passthrough()
  .safeParse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v)))
if (!parsed.success)
  throw Error('Invalid settings in ' + parsed.error.issues.map((i) => i.path.join('.')).join(', '))
export const env = parsed.data
if (
  new URL(env.CLIENT_URL).origin !== env.CLIENT_URL ||
  !(ms(env.ACCESS_TOKEN_EXPIRY) >= 1000 && ms(env.ACCESS_TOKEN_EXPIRY) <= 3600000) ||
  !(ms(env.REFRESH_TOKEN_EXPIRY) > ms(env.ACCESS_TOKEN_EXPIRY)) ||
  env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET ||
  (prod &&
    (!env.CLIENT_URL.startsWith('https://') || !env.SMTP_HOST || !process.env.MONGODB_URI)) ||
  (env.STRIPE_SECRET_KEY &&
    !(env.STRIPE_WEBHOOK_SECRET && env.STRIPE_PRO_PRICE_ID && env.STRIPE_ENTERPRISE_PRICE_ID))
)
  throw Error('Invalid environment')
export const demo = !prod && env.ENABLE_DEMO_MODE === 'true'
export const plans = {
  Free: { price: 0, members: 5, projects: 3, rules: 0 },
  Pro: { price: 499, members: 50, projects: 50, rules: 20 },
  Enterprise: { price: 1499, members: 500, projects: 500, rules: 200 },
}
