import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  FolderKanban,
  Layers,
  Users,
  CheckCircle2,
  Clock3,
  Download,
  Plus,
  CalendarDays,
  Activity,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from '../../services/api'
import { Modal } from '../../components/ui'
import { useSpace, useData, Pending, pathTo } from '../workspaces/context'
import { ProjectForm } from '../workspaces/Forms'
import { useWork } from '../tasks/work'
import { Distribution, Trend, Panel, Empty, Effort, shortDate } from './Charts'
import './insights.css'

const pct = (n) => (n == null ? '—' : n + '%')
function Metrics({ totals: t, team, showTeam }) {
  const cards = [
    [
      FolderKanban,
      'Projects',
      t.projects,
      team ? t.active + ' active · ' + pct(t.projectRate) + ' complete' : 'Visible to you',
    ],
    [Layers, 'Open tasks', t.open, t.total + ' tasks in total'],
    [
      CheckCircle2,
      'Completed',
      t.completed,
      t.rate === null ? 'No tasks yet' : pct(t.rate) + ' completion rate',
    ],
    [Clock3, 'Overdue', t.overdue, 'Open past due date'],
    ...(showTeam ? [[Users, 'Employees', t.employees, t.members + ' members in all']] : []),
  ]
  return (
    <div className={showTeam ? 'metrics teamMetrics' : 'metrics'}>
      {cards.map(([Icon, title, value, hint]) => (
        <section className="panel" key={title}>
          <div>
            <Icon />
            {title}
          </div>
          <b>{value}</b>
          <small>{hint}</small>
        </section>
      ))}
    </div>
  )
}
function Progress({ data, team, report }) {
  const { base } = useSpace()
  return (
    <Panel
      title={team ? 'Project progress' : 'My progress by project'}
      subtitle={report ? 'Completion of matching tasks' : 'Recently updated projects'}
      action={
        <Link className="accent" to={'/app' + base + '/projects'}>
          All projects
        </Link>
      }
    >
      {!data.progress.length && <Empty>No projects available yet.</Empty>}
      <div className="scrollRows">
        {data.progress.slice(0, report ? undefined : 6).map((p) => (
          <Link className="insightRow" key={p.id} to={'/app' + base + '/projects/' + p.id}>
            <i style={{ background: p.color || 'var(--brand)' }} />
            <div>
              <b>{p.name}</b>
              <small>
                {p.status} · {p.completed} of {p.total} tasks complete
              </small>
            </div>
            <progress aria-label={p.name + ' completion'} max={100} value={p.rate || 0} />
            <strong>{pct(p.rate)}</strong>
          </Link>
        ))}
      </div>
    </Panel>
  )
}
function Workload({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.hours))
  return (
    <Panel title="Workload" subtitle="Open work in hours · Remaining effort or estimate">
      <div className="scrollRows">
        {rows.map((row, i) => (
          <div className="insightRow" key={row.id || i}>
            <div>
              <b>{row.name}</b>
              <small>
                {row.count} open{row.unknown ? ' · ' + row.unknown + ' unknown' : ''}
              </small>
            </div>
            <progress aria-label={row.name + ' hours'} value={row.hours} max={max} />
            <strong>
              {row.unknown && row.unknown === row.count ? '—' : +row.hours.toFixed(2) + ' h'}
            </strong>
          </div>
        ))}
      </div>
    </Panel>
  )
}
function Watch({ data }) {
  const { base } = useSpace()
  const rows = data.progress.filter(
    (p) =>
      p.overdue ||
      p.lateMilestones ||
      ['High', 'Critical'].includes(p.risk) ||
      (p.status !== 'Completed' && p.dueDate && p.dueDate < data.today),
  )
  return (
    <Panel title="Needs attention" subtitle="High risk assessments and missed deadlines">
      {!rows.length && <Empty>No flagged projects.</Empty>}
      <div className="scrollRows">
        {rows.map((p) => (
          <Link className="insightRow" key={p.id} to={'/app' + base + '/projects/' + p.id}>
            <div>
              <b>{p.name}</b>
              <small>
                {[
                  p.overdue && p.overdue + (p.overdue === 1 ? ' overdue task' : ' overdue tasks'),
                  p.lateMilestones &&
                    p.lateMilestones +
                      (p.lateMilestones === 1 ? ' late milestone' : ' late milestones'),
                  p.status !== 'Completed' && p.dueDate < data.today && 'Project late',
                  p.risk !== 'Unassessed' && p.risk + ' risk',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </div>
            <ArrowRight />
          </Link>
        ))}
      </div>
    </Panel>
  )
}
function Tasks({ items, mine }) {
  const { base } = useSpace()
  const { open, today, project } = useWork()
  return (
    <Panel
      title={mine ? 'Assigned to me' : 'Upcoming deadlines'}
      action={
        <Link className="accent" to={'/app' + base + (mine ? '/tasks' : '/calendar')}>
          {mine ? 'My tasks' : 'Calendar'}
        </Link>
      }
    >
      {!items.length && (
        <Empty>{mine ? 'You have no open assignments.' : 'No upcoming task deadlines.'}</Empty>
      )}
      {items.map((t) => (
        <button className="insightRow" key={t._id} onClick={() => open(t._id)}>
          <CalendarDays />
          <div>
            <b>{t.title}</b>
            <small>
              <span className="font-mono">#{t.taskNumber}</span> · {project(t.projectId)?.name}
            </small>
          </div>
          <small className={t.dueDate && t.dueDate < today ? 'late' : ''}>
            {!t.dueDate ? 'No date' : t.dueDate === today ? 'Today' : shortDate(t.dueDate)}
          </small>
        </button>
      ))}
    </Panel>
  )
}
function Timeline({ data, page, change }) {
  const { base, people } = useSpace()
  const { tasks, project, open } = useWork()
  const time = new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: data.timezone,
  })
  return (
    <Panel title="Recent activity" subtitle={data.timezone}>
      {!data.activity.length && <Empty>No matching activity.</Empty>}
      {data.activity.map((e) => {
        const content = (
          <>
            <Activity />
            <div>
              <b>{people.find((p) => p.userId === e.userId)?.name || 'Former member'}</b> ·{' '}
              {e.summary}
              <small>
                {project(e.projectId)?.name} · {time.format(new Date(e.createdAt))}
              </small>
            </div>
          </>
        )
        return e.taskId && tasks.some((t) => t._id === e.taskId) ? (
          <button className="insightRow" key={e._id} onClick={() => open(e.taskId)}>
            {content}
          </button>
        ) : (
          <Link className="insightRow" key={e._id} to={'/app' + base + '/projects/' + e.projectId}>
            {content}
          </Link>
        )
      })}
      {(page > 1 || data.more) && (
        <div className="spread">
          <button className="btn" disabled={page === 1} onClick={() => change(page - 1)}>
            Newer
          </button>
          Page {page}
          <button className="btn" disabled={!data.more} onClick={() => change(page + 1)}>
            Older
          </button>
        </div>
      )}
    </Panel>
  )
}
function Summary({ data, team, report, page, change, timelineRef }) {
  const { base, space, can } = useSpace()
  return (
    <>
      <Metrics totals={data.totals} team={team} showTeam={team && !report} />
      {!report && !team && (
        <div className="insightGrid">
          <Tasks items={data.assigned} mine />
          <Tasks items={data.upcoming} />
        </div>
      )}
      <div className="insightGrid">
        <Trend
          title="Task completion"
          subtitle={shortDate(data.from) + ' – ' + shortDate(data.to) + ' · ' + data.timezone}
          rows={data.daily}
          keys={['created', 'completed']}
          bars={data.daily.length === 1}
        />
        <Distribution data={data} />
        <Progress data={data} team={team} report={report} />
        {team && data.workload && <Workload rows={data.workload} />}
        {!report && team && (
          <>
            <Tasks items={data.assigned} mine />
            <Tasks items={data.upcoming} />
          </>
        )}
        {report && (
          <>
            <Trend
              title="Weekly completions"
              subtitle="Weeks starting Monday, clipped to range"
              rows={data.weekly}
              keys={['completed']}
              bars
            />
            <Effort totals={data.totals} />
            <Trend
              title="Overdue tasks"
              subtitle="Still open, grouped by due date in range"
              rows={data.daily}
              keys={['overdue']}
              bars
            />
            <Distribution data={data} risk />
          </>
        )}
        <Trend
          title="Weekly activity"
          subtitle="Project and task actions by week"
          rows={data.weekly}
          keys={['activity']}
          bars
        />
        {team && data.riskLevels && <Watch data={data} />}
        <div ref={timelineRef} tabIndex={-1} className={team && !report ? '' : 'fullTimeline'}>
          <Timeline data={data} page={page} change={change} />
        </div>
        {team && !report && (
          <Panel
            title="Workspace team"
            action={
              <Link className="accent" to={'/app' + base + '/team'}>
                {can('members.manage') ? 'Manage' : 'View all'}
              </Link>
            }
          >
            <div className="insightRow">
              <div>
                <b>{data.totals.members} active members</b>
                <small>{data.totals.employees} with the Employee role</small>
              </div>
            </div>
            {data.plan && (
              <div className="insightRow">
                <div>
                  <b>
                    {['active', 'trialing'].includes(data.plan.status) ? data.plan.plan : 'Free'}{' '}
                    plan
                  </b>
                  <small>
                    {space.usage.count} of {space.usage.limit} seats used
                  </small>
                </div>
              </div>
            )}
          </Panel>
        )}
      </div>
    </>
  )
}
export default function Insights({ report = false }) {
  const { base, can, space, projects, people } = useSpace(),
    { today } = useWork()
  const team = can('analytics.read')
  const [creating, setCreating] = useState(false),
    [busy, setBusy] = useState(false)
  const [filters, update] = useState({
    days: '30',
    from: today,
    to: today,
    projectId: '',
    memberId: '',
    page: 1,
  })
  const { days, from, to, projectId, memberId, page } = filters
  const set = (key, value) => update({ ...filters, page: 1, [key]: value })
  const custom = days === 'custom'
  const valid =
    !custom || !!(from && to && from <= to && Date.parse(to) - Date.parse(from) <= 365 * 86400000)
  const params = new URLSearchParams({
    ...(custom ? { from, to } : { days }),
    ...(projectId && { projectId }),
    ...(memberId && { memberId }),
    page,
  })
  const query = useData(base + (report ? '/analytics?' : '/dashboard?') + params, valid)
  const timelineRef = useRef(null),
    returnToActivity = useRef(false)
  useEffect(() => {
    if (returnToActivity.current && timelineRef.current) {
      returnToActivity.current = false
      timelineRef.current.focus({ preventScroll: true })
      timelineRef.current.scrollIntoView({ block: 'center' })
    }
  }, [query.data])
  async function download() {
    setBusy(true)
    try {
      const url = URL.createObjectURL(await api('tenants' + base + '/analytics.csv?' + params))
      const a = document.createElement('a')
      a.href = url
      a.download = 'analytics-' + query.data.from + '-' + query.data.to + '.csv'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="insights">
      {!report && space.step < 4 && (
        <Link className="notice" to={pathTo(space.slug, 'setup')}>
          <Building2 />
          <span className="grow">Resume setup · Step {space.step} of 3</span>
          <ArrowRight />
        </Link>
      )}
      <div className="toolbar">
        {!report && <b>{team ? 'Workspace overview' : 'My overview'}</b>}
        <select aria-label="Date range" value={days} onChange={(e) => set('days', e.target.value)}>
          {[7, 30, 90].map((n) => (
            <option key={n} value={n}>
              Last {n} days
            </option>
          ))}
          <option value="custom">Custom dates</option>
        </select>
        {custom && (
          <>
            <input
              aria-label="Start date"
              type="date"
              value={from}
              onChange={(e) => set('from', e.target.value)}
            />
            <input
              aria-label="End date"
              type="date"
              value={to}
              onChange={(e) => set('to', e.target.value)}
            />
          </>
        )}
        {report ? (
          <>
            <select
              aria-label="Report project"
              value={projectId}
              onChange={(e) => set('projectId', e.target.value)}
            >
              <option value="">All projects</option>
              {projects
                .filter((p) => p.status !== 'Archived')
                .map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
            </select>
            <select
              aria-label="Team member"
              value={memberId}
              onChange={(e) => set('memberId', e.target.value)}
            >
              <option value="">All members</option>
              {people.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              className="btn primary"
              disabled={busy || !valid || !query.data || !!query.error}
              onClick={download}
            >
              <Download />
              Export CSV
            </button>
          </>
        ) : team ? (
          <button className="btn newProject" onClick={() => setCreating(true)}>
            <Plus />
            New project
          </button>
        ) : (
          <Link className="accent" to={'/app' + base + '/tasks'}>
            My tasks →
          </Link>
        )}
      </div>
      <small>
        {report
          ? 'Tasks created, due or completed in range. Member filters use current assignee and activity author. Project status and risk are current.'
          : (team
              ? 'Current totals for visible projects.'
              : 'Your current assignments and actions.') + ' Dates filter trends and activity.'}
      </small>
      {!valid ? (
        <p role="alert">Select a valid period of up to 366 days.</p>
      ) : query.error || !query.data ? (
        <Pending query={query} />
      ) : (
        <>
          {!query.data.totals.total && (
            <p className="notice">
              {report
                ? 'No matching tasks. Expand the dates or clear a filter.'
                : team
                  ? 'Create a project and add tasks to track delivery.'
                  : 'Your tasks will appear here when assigned.'}
            </p>
          )}
          <Summary
            data={query.data}
            report={report}
            team={team}
            page={page}
            timelineRef={timelineRef}
            change={(p) => {
              returnToActivity.current = true
              set('page', p)
            }}
          />
        </>
      )}
      {creating && (
        <Modal
          title="New project"
          description="Choose the project team and template."
          close={() => setCreating(false)}
        >
          <ProjectForm done={() => setCreating(false)} />
        </Modal>
      )}
    </div>
  )
}
