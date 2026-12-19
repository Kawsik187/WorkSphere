const dayMs = 86400000
export const localDay = (zone, date = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(date)
export const shift = (date, days) =>
  new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10)
const span = (from, to) => Math.max(0, 1 + (Date.parse(to) - Date.parse(from)) / dayMs)
const round = (n) => Math.round(n * 100) / 100
const effort = (t) => t.remainingHours ?? t.estimatedHours
const normalize = (skills) => [
  ...new Set((skills || []).map((s) => s.trim().toLowerCase()).filter(Boolean)),
]
export function classify(percent) {
  return percent > 100
    ? 'Overloaded'
    : percent > 85
      ? 'Near capacity'
      : percent >= 50
        ? 'Balanced'
        : 'Available'
}

// Spread remaining work evenly over its remaining calendar days. Carry late work forward.
export function loads(people, tasks, today, through = shift(today, 6), excludeId, from = today) {
  const days = span(from, through)
  const rows = new Map(
    people.map((p) => [
      p.userId,
      {
        userId: p.userId,
        name: p.name,
        avatar: p.avatar,
        department: p.department,
        skills: p.skills,
        weekly: p.weeklyCapacityHours ?? 40,
        capacity: round(((p.weeklyCapacityHours ?? 40) * days) / 7),
        hours: 0,
        unknown: 0,
        overdue: 0,
        taskIds: [],
      },
    ]),
  )
  for (const t of tasks) {
    const row = rows.get(t.assigneeId)
    if (!row || t.status === 'Completed' || (excludeId && t._id === excludeId)) continue
    const start = t.startDate > today ? t.startDate : today
    const end = t.dueDate ? (t.dueDate > start ? t.dueDate : start) : shift(start, 6)
    const overlap = span(start > from ? start : from, end < through ? end : through)
    if (!overlap) continue
    row.taskIds.push(t._id)
    if (t.dueDate && t.dueDate < today) row.overdue++
    if (effort(t) == null) row.unknown++
    else row.hours += (effort(t) * overlap) / span(start, end)
  }
  for (const row of rows.values()) {
    row.hours = round(row.hours)
    row.free = round(Math.max(0, row.capacity - row.hours))
    row.utilization = row.capacity ? round((row.hours / row.capacity) * 100) : null
    row.status =
      row.hours > row.capacity
        ? 'Overloaded'
        : !row.capacity
          ? 'Unavailable'
          : row.unknown
            ? 'Incomplete'
            : classify(row.utilization)
  }
  return { today, from, through, rows: [...rows.values()] }
}

export function rank(people, tasks, task, today) {
  const required = normalize(task.requiredSkills)
  const hours = effort(task) ?? null
  const from = task.startDate > today ? task.startDate : today
  const overdue = task.dueDate && task.dueDate < today
  const through = overdue ? from : task.dueDate || shift(from, 6)
  const { rows } = loads(people, tasks, today, through, task._id, from)
  const candidates = rows
    .map((row, i) => {
      const profile = people[i],
        skills = normalize(profile.skills)
      const matched = required.filter((s) => skills.includes(s)),
        missing = required.filter((s) => !skills.includes(s))
      const years = profile.relevantExperience
      const skillMatch = required.length ? (100 * matched.length) / required.length : 50
      const capacityScore = !row.capacity
        ? 0
        : hours === 0
          ? 100
          : hours > 0
            ? Math.min(100, (100 * row.free) / hours)
            : (100 * row.free) / row.capacity
      const experienceScore = years == null ? 50 : Math.min(100, years * 20)
      const warnings = []
      if (overdue) warnings.push('Deadline passed. Capacity is for today only.')
      if (!required.length) warnings.push('No skills requested. Neutral skill score.')
      if (years == null) warnings.push('Experience unknown. Neutral experience score.')
      if (hours === null) warnings.push('Task effort missing. Using free capacity percentage.')
      if (row.unknown) warnings.push('Existing estimates missing. Free hours are an upper bound.')
      const fits =
        !row.capacity || hours > row.free ? false : hours === null || row.unknown ? null : true
      const explanation =
        matched.length +
        ' of ' +
        required.length +
        ' requested skills matched. ' +
        row.free +
        ' h available through ' +
        through +
        '. ' +
        (fits === false
          ? 'Insufficient capacity.'
          : fits
            ? 'Estimated effort fits.'
            : 'Capacity uncertain.')
      return {
        userId: row.userId,
        name: row.name,
        avatar: row.avatar,
        matched,
        missing,
        years,
        free: row.free,
        utilization: row.utilization,
        fits,
        skillMatch: round(skillMatch),
        capacityScore: round(capacityScore),
        experienceScore,
        explanation,
        warnings,
        score: round(0.45 * skillMatch + 0.35 * capacityScore + 0.2 * experienceScore),
      }
    })
    .sort((a, b) => b.score - a.score || b.free - a.free || a.userId.localeCompare(b.userId))
    .slice(0, 3)
  return { from, through, hours, required, priority: task.priority, candidates }
}
