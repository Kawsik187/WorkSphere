import { it, expect } from 'vitest'
import { loads, rank, classify } from '../src/services/scoring.js'
import { assess, riskLevel } from '../src/services/risk.js'
import { quietUntil } from '../src/services/notifications.js'
const today = '2026-01-01',
  person = {
    userId: 'u',
    name: 'Raj',
    weeklyCapacityHours: 35,
    skills: ['  REACT ', 'css'],
    relevantExperience: 3,
  }
const task = { assigneeId: 'u', estimatedHours: 20, remainingHours: 15, _id: 'a' }
it('normalizes and deduplicates skills and applies 45/35/20', () => {
  const row = rank(
    [person],
    [task],
    { requiredSkills: ['React', 'react', 'Node'], estimatedHours: 40 },
    today,
  ).candidates[0]
  expect(row).toMatchObject({
    skillMatch: 50,
    matched: ['react'],
    missing: ['node'],
    capacityScore: 50,
    experienceScore: 60,
    score: 52,
    fits: false,
  })
})
it('documents neutral inputs and reports unavailable capacity', () => {
  const r = rank([{ userId: 'u', weeklyCapacityHours: 0 }], [], {}, today).candidates[0]
  expect(r).toMatchObject({
    score: 32.5,
    skillMatch: 50,
    experienceScore: 50,
    capacityScore: 0,
    fits: false,
  })
  expect(r.warnings).toHaveLength(3)
})
it('uses only the assignment window, excludes the task being reassigned and returns three people', () => {
  const people = Array.from({ length: 5 }, (_, i) => ({ ...person, userId: i ? String(i) : 'u' }))
  const result = rank(people, [task], { ...task, dueDate: '2026-01-02' }, today)
  expect(result.candidates).toHaveLength(3)
  expect(rank([person], [task], { ...task, dueDate: '2026-01-02' }, today).candidates[0].free).toBe(
    10,
  )
})
it('allocates overlapping work, carries overdue work and excludes completed and future tasks', () => {
  const rows = [
    { ...task, dueDate: '2026-01-15' },
    { ...task, dueDate: '2025-11-11' },
    { ...task, status: 'Completed' },
    { ...task, startDate: '2026-01-09' },
  ]
  expect(loads([person], rows, today).rows[0]).toMatchObject({
    hours: 22,
    free: 13,
    overdue: 1,
    status: 'Balanced',
  })
})
it('keeps unknown effort distinct from zero and handles zero hours', () => {
  expect(loads([person], [{ assigneeId: 'u' }], today).rows[0]).toMatchObject({
    unknown: 1,
    status: 'Incomplete',
  })
  expect(loads([{ ...person, weeklyCapacityHours: 0 }], [task], today).rows[0]).toMatchObject({
    utilization: null,
    status: 'Overloaded',
  })
  expect([49, 50, 85, 85.1, 100, 101].map(classify)).toEqual([
    'Available',
    'Balanced',
    'Balanced',
    'Near capacity',
    'Near capacity',
    'Overloaded',
  ])
})
it('scores overdue pressure, priority, dependencies and stale activity', () => {
  const tasks = ['a', 'b'].map((_id) => ({
    ...task,
    _id,
    dueDate: '2025-01-01',
    priority: 'High',
    updatedAt: new Date('2025-11-02'),
  }))
  tasks[1].dependencyIds = ['a']
  const r = assess({ memberIds: ['u'], dueDate: today }, tasks, [person], today, 'UTC')
  expect(r).toMatchObject({
    riskScore: 90,
    riskLevel: 'Critical',
    blocked: ['b'],
    urgent: ['a', 'b'],
    overdue: ['a', 'b'],
    capacity: 5,
  })
  expect([0, 29, 30, 59, 60, 79, 80, 100].map(riskLevel)).toEqual([
    'Low',
    'Low',
    'Medium',
    'Medium',
    'High',
    'High',
    'Critical',
    'Critical',
  ])
})
it('flags missing estimates and milestones without inventing effort', () => {
  const r = assess({ memberIds: [], milestones: [{ date: '2025-01-01' }] }, [{}], [], today, 'UTC')
  expect(r.unknown).toBe(1)
  expect(r.warnings).toHaveLength(2)
  expect(r.components.Pressure).toBe(100)
})
it('delays ordinary notifications through local overnight quiet hours', () => {
  expect(
    quietUntil(
      { quiet: true, start: 22, end: 8 },
      'Asia/Kolkata',
      new Date('2026-01-01T17:00Z'),
    ).toISOString(),
  ).toBe('2026-01-02T02:30:00.000Z')
})
it('matches exact 45/35/20 and workload percentage specification examples', () => {
  const candidate = rank(
    [{ userId: 'u1', name: 'Priya', weeklyCapacityHours: 40, skills: ['React'], relevantExperience: 3 }],
    [],
    { requiredSkills: ['React'], estimatedHours: 50 },
    today,
  ).candidates[0]
  expect(candidate).toMatchObject({
    skillMatch: 100,
    capacityScore: 80,
    experienceScore: 60,
    score: 85,
  })
  const load = loads(
    [{ userId: 'u1', name: 'Priya', weeklyCapacityHours: 40 }],
    [{ assigneeId: 'u1', estimatedHours: 30, dueDate: '2026-01-07' }],
    today,
  ).rows[0]
  expect(load).toMatchObject({ hours: 30, capacity: 40, utilization: 75, status: 'Balanced' })
})
