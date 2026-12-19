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
    PORT: z.coerce.number().int().positive().max(65535).default(4100),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(1).default(0),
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
    REDIS_URL: z
      .string()
      .url()
      .regex(/^rediss?:\/\//)
      .optional(),
    JOB_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(3),
    ENTERPRISE_MEMBERS: z.coerce.number().int().min(50).max(500).default(500),
    ENTERPRISE_PROJECTS: z.coerce.number().int().min(50).max(500).default(500),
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
  (prod && (!env.REDIS_URL || env.ENABLE_DEMO_MODE === 'true')) ||
  (prod &&
    (!env.CLIENT_URL.startsWith('https://') || !env.SMTP_HOST || !process.env.MONGODB_URI)) ||
  (env.STRIPE_SECRET_KEY &&
    !(
      env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_') &&
      env.STRIPE_PRO_PRICE_ID?.startsWith('price_') &&
      env.STRIPE_ENTERPRISE_PRICE_ID?.startsWith('price_') &&
      env.STRIPE_PRO_PRICE_ID !== env.STRIPE_ENTERPRISE_PRICE_ID
    ))
)
  throw Error('Invalid environment')
export const demo = !prod && env.ENABLE_DEMO_MODE === 'true'
const basic = ['Kanban', 'Basic analytics', 'Security Center']
const pro = [
  ...basic,
  'Recommendations',
  'Advanced analytics',
  'Workload',
  'Risk detection',
  'Automations',
]
export const plans = {
  Free: { price: 0, members: 5, projects: 3, rules: 0, features: basic },
  Pro: { price: 1999, members: 50, projects: 50, rules: 20, features: pro },
  Enterprise: {
    price: 9999,
    members: env.ENTERPRISE_MEMBERS,
    projects: env.ENTERPRISE_PROJECTS,
    rules: 200,
    features: [...pro, 'Branding', 'Advanced audit filters', 'Extended reporting'],
  },
}
