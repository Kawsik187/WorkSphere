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
const report = z
  .strictObject({
    projectId: id.optional(),
    memberId: id.optional(),
    days: z.enum(['7', '30', '90']).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
  })
  .refine(
    ({ days, from, to }) =>
      (!from && !to) ||
      (!days &&
        !!from &&
        !!to &&
        from <= to &&
        Date.parse(to) - Date.parse(from) <= 365 * 86400000),
    'Choose a date range of up to 366 days.',
  )
const clock = z.number().int().min(0).max(23)
const automation = z
  .strictObject({
    name: title,
    enabled: z.boolean(),
    trigger: z.enum(['created', 'assigned', 'status', 'overdue', 'risk']),
    conditions: z.strictObject({
      projectId: id.optional(),
      priorities: z.array(shared.priority).max(4).optional(),
      status: status.optional(),
      assigneeId: id.optional(),
      riskLevel: z.enum(['Low', 'Medium', 'High', 'Critical']).optional(),
      threshold: z.number().int().min(0).max(100).optional(),
    }),
    actions: z.discriminatedUnion('type', [
      z.strictObject({ type: z.literal('notify') }),
      z.strictObject({ type: z.literal('manager') }),
      z.strictObject({ type: z.literal('priority'), value: shared.priority }),
      z.strictObject({ type: z.literal('label'), value: z.string().trim().min(1).max(40) }),
    ]),
  })
  .refine(
    ({ trigger, conditions: c, actions: a }) =>
      trigger === 'risk'
        ? c.threshold != null &&
          !c.status &&
          !c.assigneeId &&
          !c.priorities &&
          ['notify', 'manager'].includes(a.type)
        : !c.riskLevel && c.threshold == null,
    'Choose conditions and an action compatible with the trigger.',
  )
export const delivery = {
  automation,
  enabled: z.strictObject({ enabled: z.boolean() }),
  notifications: z.strictObject({
    priority: z.enum(['Critical', 'Important', 'General']).optional(),
    read: z.enum(['read', 'unread']).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  }),
  preferences: z
    .strictObject({
      important: z.boolean(),
      general: z.boolean(),
      digest: z.boolean(),
      quiet: z.boolean(),
      start: clock,
      end: clock,
    })
    .refine((p) => !p.quiet || p.start !== p.end, 'Choose distinct hours.'),
  workload: z.strictObject({
    period: z.enum(['week', 'month']).default('week'),
    projectId: id.optional(),
    department: z.string().trim().min(1).max(80).optional(),
  }),
  recommendation: z
    .strictObject({
      projectId: id,
      taskId: id.optional(),
      requiredSkills: words,
      estimatedHours: hours,
      remainingHours: hours,
      priority: shared.priority,
      dueDate: shared.dueDate,
      startDate: shared.startDate,
    })
    .refine((x) => !x.startDate || !x.dueDate || x.startDate <= x.dueDate, 'Check task dates.'),
  dashboard: report,
  analytics: report,
  'analytics.csv': report,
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
