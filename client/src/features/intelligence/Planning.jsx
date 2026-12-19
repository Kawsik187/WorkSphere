import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as Dialog from '@radix-ui/react-dialog'
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useSpace, useData, Pending } from '../workspaces/context'
import { useWork, Avatar } from '../tasks/work'

function Summary({ items }) {
  return (
    <div className="planGrid">
      {Object.entries(items).map(([k, v]) => (
        <div key={k} className="panel">
          <small>{k}</small>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  )
}
function Chart({ rows, choose }) {
  return (
    <div className="panel">
      <h2>Distribution</h2>
      <p className="muted">Select a bar to filter the list.</p>
      <ResponsiveContainer width="100%" height={206}>
        <BarChart data={rows} margin={{ top: 20, right: 12, left: -20 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
          <XAxis
            dataKey="name"
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--muted)', fontSize: 12 }}
          />
          <YAxis
            allowDecimals={false}
            domain={[0, 'dataMax']}
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--muted)', fontSize: 12 }}
          />
          <Tooltip
            contentStyle={{
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              borderRadius: 'var(--round-sm)',
              boxShadow: 'var(--shadow-float)',
              fontSize: 12,
            }}
            itemStyle={{ color: 'var(--ink)' }}
            cursor={{ fill: 'var(--surface-2)' }}
          />
          <Bar
            dataKey="count"
            fill="var(--brand)"
            radius={[4, 4, 0, 0]}
            maxBarSize={48}
            onClick={(_, i) => choose(rows[i].name)}
            cursor="pointer"
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
function Filter({ name, value, set, options }) {
  return (
    <select aria-label={name} value={value} onChange={(e) => set(e.target.value)}>
      <option value="">All {name}</option>
      {options.map((x) => (
        <option key={x._id || x} value={x._id || x}>
          {x.name || x}
        </option>
      ))}
    </select>
  )
}
function TaskLinks({ ids, close }) {
  const { tasks, open, project } = useWork()
  const selected = new Set(ids)
  return tasks
    .filter((t) => selected.has(t._id))
    .sort((a, b) => (a.dueDate || 'z').localeCompare(b.dueDate || 'z'))
    .map((t) => (
      <button
        className="linkedTask"
        key={t._id}
        onClick={() => {
          close?.()
          open(t._id)
        }}
      >
        <span className="font-mono">#{t.taskNumber}</span> {t.title} · {project(t.projectId)?.name} ·{' '}
        {t.dueDate || 'No deadline'} · {t.remainingHours ?? t.estimatedHours ?? 'Unknown'} h
      </button>
    ))
}
const levels = ['Low', 'Medium', 'High', 'Critical']
const bands = ['Available', 'Balanced', 'Near capacity', 'Overloaded', 'Incomplete', 'Unavailable']
function distribution(rows, key, labels) {
  return labels
    .map((name) => ({ name, count: rows.filter((r) => r[key] === name).length }))
    .filter((r) => r.count)
}
export function Workload() {
  const { base, can, people, projects } = useSpace(),
    { add } = useWork()
  const [period, change] = useState('week'),
    [projectId, pick] = useState(''),
    [department, filter] = useState(''),
    [term, search] = useState(''),
    [band, set] = useState(''),
    [selected, select] = useState('')
  const team = can('workload.team')
  const query = useData(
    base +
      '/workload?' +
      new URLSearchParams({
        period,
        ...(projectId && { projectId }),
        ...(department && { department }),
      }),
  )
  const data = query.data,
    rows = data?.rows || []
  const total = (k) => Number(rows.reduce((s, r) => s + r[k], 0).toFixed(2))
  const member = rows.find((r) => r.userId === selected)
  const visible = rows.filter(
    (r) => (!band || r.status === band) && r.name?.toLowerCase().includes(term.toLowerCase()),
  )
  return (
    <div className="planning">
      <div className="toolbar">
        <select
          aria-label="Workload period"
          value={period}
          onChange={(e) => change(e.target.value)}
        >
          <option value="week">Next 7 days</option>
          <option value="month">Next 30 days</option>
        </select>
        <Filter
          name="projects"
          value={projectId}
          set={pick}
          options={projects.filter((p) => p.status !== 'Archived')}
        />
        {team && (
          <Filter
            name="departments"
            value={department}
            set={filter}
            options={[...new Set(people.map((p) => p.department).filter(Boolean))]}
          />
        )}
      </div>
      {query.error || !data ? (
        <Pending query={query} />
      ) : (
        <>
          <small>
            {data.today} – {data.through} · Visible work only. Capacity is for scheduling and does
            not measure performance.
          </small>
          <Summary
            items={{
              Capacity: total('capacity') + ' h',
              Allocated: total('hours') + ' h',
              Available: total('free') + ' h',
              Overloaded: rows.filter((r) => r.status === 'Overloaded').length,
            }}
          />
          {!!total('unknown') && (
            <p className="notice">
              {total('unknown')} missing estimates. Allocated hours are a minimum and availability
              is an upper bound.
            </p>
          )}
          {!!rows.length && <Chart rows={distribution(rows, 'status', bands)} choose={set} />}
          <section className="panel">
            <div className="toolbar">
              <input
                type="search"
                aria-label="Find employee"
                placeholder="Find employee"
                value={term}
                onChange={(e) => search(e.target.value)}
              />
              <Filter name="capacity levels" value={band} set={set} options={bands} />
            </div>
            {!visible.length && <p>No matching team members.</p>}
            <div role="table" aria-label="Capacity by member">
              {visible.map((r) => (
                <div role="row" key={r.userId} className="planRow">
                  <div role="cell">
                    <button className="row" onClick={() => select(r.userId)}>
                      <Avatar id={r.userId} />
                      <b>{r.name}</b>
                    </button>
                  </div>
                  <div role="cell">
                    <small>
                      {r.hours} / {r.capacity} h · {r.free} h free · {r.taskIds.length} tasks
                    </small>
                    <progress
                      aria-label={r.name + ' workload'}
                      value={Math.min(100, r.utilization ?? (r.hours ? 100 : 0))}
                      max="100"
                      data-state={r.status}
                    />
                  </div>
                  <div role="cell">
                    <button className="btn" onClick={() => select(r.userId)}>
                      {r.status} · {r.utilization ?? '—'}
                      {r.utilization != null ? '%' : ''}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
          {team && !!data.unassigned.length && (
            <details className="panel">
              <summary>Assign open tasks ({data.unassigned.length})</summary>
              <TaskLinks ids={data.unassigned} />
            </details>
          )}
          {member && (
            <Dialog.Root open onOpenChange={() => select('')}>
              <Dialog.Portal>
                <Dialog.Overlay className="veil" />
                <Dialog.Content className="taskDrawer planning">
                  <Dialog.Close className="btn">Close</Dialog.Close>
                  <Dialog.Title>{member.name}</Dialog.Title>
                  <Dialog.Description>
                    {member.weekly} h/week · {member.hours} h allocated · {member.overdue} overdue ·{' '}
                    {member.unknown} unknown estimates
                  </Dialog.Description>
                  <p>{member.skills?.join(' · ') || 'No skills listed'}</p>
                  <p>
                    Projects ·{' '}
                    {projects
                      .filter((p) => p.status !== 'Archived' && p.memberIds.includes(member.userId))
                      .map((p) => p.name)
                      .join(', ') || 'None'}
                  </p>
                  {team && member.status === 'Overloaded' && (
                    <p className="notice">
                      Move at least {(member.hours - member.capacity).toFixed(1)} h. Open a task and
                      compare suggested assignees before saving.
                    </p>
                  )}
                  {member.suggestions?.map((s) => (
                    <div key={s.id}>
                      <b>
                        Consider {s.name} for {s.hours} h
                      </b>
                      <TaskLinks ids={[s.id]} close={() => select('')} />
                    </div>
                  ))}
                  {team &&
                    projects.some(
                      (p) => p.status !== 'Archived' && p.memberIds.includes(member.userId),
                    ) && (
                      <button
                        className="btn primary"
                        onClick={() => {
                          select('')
                          add(
                            projectId ||
                              projects.find(
                                (p) =>
                                  p.status !== 'Archived' && p.memberIds.includes(member.userId),
                              )._id,
                            'To Do',
                            null,
                            member.userId,
                          )
                        }}
                      >
                        Assign new task
                      </button>
                    )}
                  <h3>Active tasks and deadlines</h3>
                  <TaskLinks ids={member.taskIds} close={() => select('')} />
                  {!member.taskIds.length && <p>No work in this period.</p>}
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          )}
        </>
      )}
    </div>
  )
}
export function Risks() {
  const { base, projects } = useSpace(),
    { project } = useWork()
  const [level, set] = useState(''),
    [id, pick] = useState('')
  const query = useData(base + '/risks')
  if (query.error || !query.data) return <Pending query={query} />
  const rows = query.data,
    visible = rows.filter((r) => (!id || r.projectId === id) && (!level || r.riskLevel === level))
  return (
    <div className="planning">
      <p>
        Rule-based decision support. Scores describe current delivery pressure and cannot guarantee
        outcomes.
      </p>
      <Summary
        items={{
          Monitored: rows.length,
          High: rows.filter((r) => r.riskLevel === 'High').length,
          Critical: rows.filter((r) => r.riskLevel === 'Critical').length,
        }}
      />
      {!!rows.length && <Chart rows={distribution(rows, 'riskLevel', levels)} choose={set} />}
      <div className="toolbar">
        <Filter
          name="projects"
          value={id}
          set={pick}
          options={projects.filter((p) => rows.some((r) => r.projectId === p._id))}
        />
        <Filter name="risk levels" value={level} set={set} options={levels} />
      </div>
      <h2>Latest assessments</h2>
      {!visible.length && <p className="panel">No matching active projects.</p>}
      {visible.map((r) => (
        <section className="panel planning" key={r.projectId}>
          <div className="spread">
            <Link className="accent" to={'/app' + base + '/projects/' + r.projectId}>
              {project(r.projectId)?.name}
            </Link>
            <b className="font-mono">
              {r.riskLevel} · {r.riskScore}/100
            </b>
          </div>
          <progress
            max="100"
            data-state={r.riskLevel}
            value={r.riskScore}
            aria-label="Risk score"
          />
          <small>
            {new Date(r.evaluatedAt).toLocaleString()} · {r.hours} h known work · {r.capacity} h
            available after workspace commitments · {r.days} days
          </small>
          <p>{r.explanation}</p>
          {r.warnings.map((s) => (
            <small key={s}>{s}</small>
          ))}
          {r.recommendations.map((s) => (
            <p key={s}>→ {s}</p>
          ))}
          <details>
            <summary>Score breakdown and affected tasks</summary>
            {Object.entries(r.components).map(([key, v]) => (
              <p key={key}>
                {key} · {v}/100
              </p>
            ))}
            <TaskLinks ids={[...r.blocked, ...r.overdue, ...r.urgent]} />
          </details>
        </section>
      ))}
    </div>
  )
}
