import { delivery, projectFields } from './delivery.js'
import { z } from 'zod'
export const slug = z
  .string()
  .min(2)
  .max(50)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens.')
const text = z.string().trim().max(80)
const name = text.min(2)
const timezone = z
  .string()
  .max(80)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value })
      return true
    } catch {
      return false
    }
  }, 'Select a valid time zone.')
const role = z.enum(['Manager', 'Employee'])
const email = z.string().trim().toLowerCase().max(254).pipe(z.email())
const password = z
  .string()
  .min(1)
  .refine((p) => Buffer.byteLength(p) <= 72)
const id = z.uuid()
const settings = {
  name,
  industry: text,
  size: text,
  timezone,
  description: z.string().trim().max(500),
}
export const input = {
  ...delivery,
  checkout: z.strictObject({ plan: z.enum(['Pro', 'Enterprise']) }),
  simulate: z.strictObject({ plan: z.enum(['Free', 'Pro', 'Enterprise']) }),
  create: z.strictObject(settings).partial().extend({ name, slug }),
  settings: z
    .strictObject({
      ...settings,
      brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      logo: z.string().trim().max(4),
    })
    .partial()
    .refine((x) => Object.keys(x).length > 0),
  invite: z.strictObject({ email, role }),
  accept: z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/) }),
  role: z.strictObject({ role }),
  transfer: z.strictObject({ memberId: id, password }),
  close: z.strictObject({ password }),
  profile: z
    .strictObject({
      department: text,
      designation: text,
      skills: z.array(text.min(1)).max(30),
      weeklyCapacityHours: z.number().min(0).max(168),
      relevantExperience: z.number().min(0).max(80).nullable(),
    })
    .partial()
    .refine((x) => Object.keys(x).length > 0),
  project: z.strictObject({
    ...projectFields,
    name,
    description: z.string().trim().max(500).optional(),
    visibility: z.enum(['Workspace', 'Private']).default('Workspace'),
    memberIds: z.array(id).max(499).default([]),
    template: z
      .enum([
        'Software development',
        'Bug tracking',
        'Marketing campaign',
        'College project',
        'Startup operations',
        'Blank project',
      ])
      .default('Blank project'),
  }),
  access: z.strictObject({
    visibility: z.enum(['Workspace', 'Private']),
    memberIds: z.array(id).max(500),
  }),
  progress: z.strictObject({ step: z.union([z.literal(3), z.literal(4)]) }),
  empty: z.strictObject({}),
  id,
}
