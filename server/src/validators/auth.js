import { z } from 'zod'
const email = z.string().trim().toLowerCase().max(254).pipe(z.email())
const password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .refine((p) => Buffer.byteLength(p) <= 72, 'Use at most 72 bytes')
const name = z.string().trim().min(2).max(80)
const token = z.string().regex(/^[a-f0-9]{64}$/, 'Invalid email link')
export const schemas = {
  register: z.strictObject({ name, email, password }),
  login: z.strictObject({
    email,
    password: z
      .string()
      .min(1)
      .max(72)
      .refine((p) => Buffer.byteLength(p) <= 72),
  }),
  forgot: z.strictObject({ email }),
  verify: z.strictObject({ token }),
  reset: z.strictObject({ token, password }),
  change: z.strictObject({
    currentPassword: z
      .string()
      .min(1)
      .max(72)
      .refine((p) => Buffer.byteLength(p) <= 72),
    password,
  }),
  profile: z.strictObject({
    name,
    bio: z.string().trim().max(500),
    theme: z.enum(['light', 'dark', 'system']),
    timezone: z
      .string()
      .refine((s) => Intl.supportedValuesOf('timeZone').includes(s) || s === 'UTC'),
  }),
  id: z.uuid(),
}
