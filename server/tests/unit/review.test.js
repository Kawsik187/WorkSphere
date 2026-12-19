import { expect, it, vi } from 'vitest'
import { usage, effective } from '../../src/services/entitlements.js'
import { assess } from '../../src/services/risk.js'
import { rank } from '../../src/services/scoring.js'
import { workload } from '../../src/services/intelligence.js'

vi.mock('../../src/services/tenants.js', async (original) => ({
  ...(await original()),
  members: async (ctx) => ctx.people,
}))
const today = '2026-01-12'
const member = { userId: 'a', weeklyCapacityHours: 35 }
it('uses today for overdue recommendations and distinguishes zero from missing effort', () => {
  const overdue = rank([member], [], { dueDate: '2026-01-05', estimatedHours: 4 }, today)
  expect(overdue.through).toBe(today)
  expect(overdue.candidates[0]).toMatchObject({ free: 5, fits: true })
  const full = [{ assigneeId: 'a', estimatedHours: 35 }]
  expect(rank([member], full, { remainingHours: 0 }, today).candidates[0]).toMatchObject({
    capacityScore: 100,
    fits: true,
  })
  expect(rank([member], full, {}, today).candidates[0]).toMatchObject({
    capacityScore: 0,
    fits: null,
  })
})
it('does not invent pressure for known zero remaining effort without capacity', () => {
  const result = assess(
    { memberIds: [], dueDate: today },
    [{ remainingHours: 0 }],
    [],
    today,
    'UTC',
  )
  expect(result.components.Pressure).toBe(0)
})
it('does not suggest more hours than one recipient has available', async () => {
  const people = [member, { userId: 'b', weeklyCapacityHours: 20, name: 'Target' }]
  const project = { _id: 'p', memberIds: ['a', 'b'] }
  const tasks = [1, 2, 3].map((_id) => ({
    _id,
    projectId: 'p',
    assigneeId: 'a',
    estimatedHours: 15,
  }))
  const db = { projects: { one: async () => project }, tasks: { aggregate: async () => tasks } }
  const { rows } = await workload(
    { db, people, user: { _id: 'a' }, tenant: { timezone: 'UTC' }, member: { role: 'Manager' } },
    null,
    { projectId: 'p', period: 'week' },
  )
  expect(rows[0].suggestions).toHaveLength(1)
  expect(rows[1].free).toBe(20)
})
it('checks all quota counts against one plan snapshot and rejects invalid period ends', async () => {
  const count = async () => 3
  const db = {
    members: { count },
    projects: { count },
    automations: { count },
    attachments: { aggregate: async () => [] },
    billing: {
      one: vi.fn(async () => ({
        plan: 'Pro',
        status: 'active',
        billingProvider: 'stripe',
        stripeSubscriptionId: 'sub_fixture',
        currentPeriodEnd: new Date(Date.now() + 60000),
      })),
    },
  }
  expect((await usage(db)).members.remaining).toBe(47)
  expect(db.billing.one).toHaveBeenCalledTimes(1)
  expect(effective({ ...(await db.billing.one()), currentPeriodEnd: new Date(NaN) })).toBe('Free')
})
