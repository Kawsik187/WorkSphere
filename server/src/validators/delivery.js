import { z } from 'zod'
const id = z.uuid()
const title = z.string().trim().min(1).max(160)
const words = z.array(z.string().trim().min(1).max(40)).max(24)
const hours = z.number().min(0).max(100000).nullable()
const status = z.enum(['Backlog', 'To Do', 'In Progress', 'In Review', 'Completed'])
const shared = {
  priority: z.enum(['Low', 'Medium', 'High', 'Urgent']),
  startDate: z.iso.date().nullable(),
  dueDate: z.iso.date().nullable(),
  estimatedHours: hours,
  description: z.string().trim().max(5000),
}
export const projectFields = z
  .object({
    ...shared,
    icon: z.enum(['Folder', 'Code', 'Design', 'Launch', 'Team']),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    managerId: id,
    status: z.enum(['Planning', 'Active', 'On Hold', 'Completed']),
    milestones: z
      .array(z.strictObject({ name: title, date: z.iso.date(), done: z.boolean() }))
      .max(100),
  })
  .partial().shape
const fields = z
  .strictObject({
    ...shared,
    title,
    status,
    assigneeId: id.nullable(),
    tags: words,
    requiredSkills: words,
    actualHours: hours,
    remainingHours: hours,
    parentTaskId: id.nullable(),
    dependencyIds: z.array(id).max(100),
  })
  .partial()
const version = z.number().int().nonnegative()
const create = fields.extend({ title })
export const delivery = {
  editProject: z
    .strictObject({
      ...projectFields,
      name: title.optional(),
      status: z.enum(['Planning', 'Active', 'On Hold', 'Completed', 'Archived']).optional(),
    })
    .refine((data) => Object.keys(data).length > 0),
  newTask: create.extend({ projectId: id }),
  projectTask: create,
  editTask: fields.extend({ version }).refine((data) => Object.keys(data).length > 1),
  move: z.strictObject({ version, status, beforeId: id.nullable().optional() }),
  deleteTask: z.strictObject({ version }),
  comment: z.strictObject({
    content: z.string().trim().min(1).max(4000),
    mentions: z.array(id).max(30).default([]),
  }),
  search: z.strictObject({
    q: z.string().trim().min(1).max(80),
    page: z.coerce.number().int().min(1).max(500).default(1),
  }),
  calendar: z
    .strictObject({ from: z.iso.date(), to: z.iso.date() })
    .refine((x) => x.from <= x.to && Date.parse(x.to) - Date.parse(x.from) <= 62 * 86400000),
  page: z.strictObject({ after: z.coerce.number().int().nonnegative().default(0) }),
}
