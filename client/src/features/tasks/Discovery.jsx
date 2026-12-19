import { toast } from 'sonner'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  format,
  parseISO,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  addWeeks,
  addMonths,
} from 'date-fns'
import { AtSign, Search, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { NotificationBell } from '../intelligence/Notifications'
import { Modal, ThemeToggle } from '../../components/ui'
import { useSpace, useWrite, useData, Pending } from '../workspaces/context'
import { useWork } from './work'
const dateKey = (date) => format(date, 'yyyy-MM-dd')
export function Calendar({ parent }) {
  const { base, space, projects } = useSpace(),
    { today, open } = useWork(),
    navigate = useNavigate()
  const [mode, setMode] = useState('Month'),
    [date, setDate] = useState(parseISO(today)),
    [mine, setMine] = useState(false),
    [kind, setKind] = useState(''),
    [project, setProject] = useState('')
  const selected = parent?._id || project
  const month = mode !== 'Week',
    shift = month ? addMonths : addWeeks
  const start = startOfWeek(month ? startOfMonth(date) : date, { weekStartsOn: 1 })
  const end = endOfWeek(month ? endOfMonth(date) : date, { weekStartsOn: 1 })
  const query = useData(base + '/calendar?from=' + dateKey(start) + '&to=' + dateKey(end))
  const events = query.data?.filter(
    (e) =>
      (!selected || e.projectId === selected) &&
      (!kind || e.type === kind) &&
      (!mine || e.assigneeId === space.member.userId),
  )
  const byDay = new Map()
  for (const event of events || []) {
    if (!byDay.has(event.date)) byDay.set(event.date, [])
    byDay.get(event.date).push(event)
  }
  return (
    <section className="panel schedule">
      <div className="toolbar">
        <button
          className="btn"
          aria-label="Previous period"
          onClick={() => setDate(shift(date, -1))}
        >
          <ChevronLeft />
        </button>
        <h2>
          {month
            ? format(date, 'MMMM yyyy')
            : format(start, 'MMM d') + ' – ' + format(end, 'MMM d, yyyy')}
        </h2>
        <button className="btn" aria-label="Next period" onClick={() => setDate(shift(date, 1))}>
          <ChevronRight />
        </button>
        <button className="btn" onClick={() => setDate(parseISO(today))}>
          Today
        </button>
        <select aria-label="Calendar view" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option>Month</option>
          <option>Week</option>
          <option>Agenda</option>
        </select>
        <button
          className="btn"
          aria-pressed={mine}
          onClick={() => {
            setMine(!mine)
            setKind('')
          }}
        >
          {mine ? 'Show everyone' : 'My deadlines'}
        </button>
      </div>
      <div className="toolbar">
        <input
          type="date"
          aria-label="Jump to date"
          value={dateKey(date)}
          onChange={(e) => {
            if (e.target.value) setDate(parseISO(e.target.value))
          }}
        />
        {!parent && (
          <select
            aria-label="Calendar project"
            value={project}
            onChange={(e) => setProject(e.target.value)}
          >
            <option value="">All projects</option>
            {projects
              .filter((p) => p.status !== 'Archived')
              .map((p) => (
                <option value={p._id} key={p._id}>
                  {p.name}
                </option>
              ))}
          </select>
        )}
        {!mine && (
          <select aria-label="Event type" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All events</option>
            <option>Task</option>
            <option>Milestone</option>
            <option>Project</option>
          </select>
        )}
      </div>
      <small>{space.timezone} · Tasks, project deadlines and milestones</small>
      {query.error || !events ? (
        <Pending query={query} />
      ) : (
        <div
          role="region"
          aria-label="Calendar events"
          tabIndex={0}
          className={mode === 'Agenda' ? 'calendarGrid agenda' : 'calendarGrid'}
        >
          {mode === 'Agenda' &&
            !events.some((e) => e.date.slice(0, 7) === dateKey(date).slice(0, 7)) && (
              <p>No matching deadlines this month.</p>
            )}
          {eachDayOfInterval({ start, end }).map((day) => {
            const key = dateKey(day)
            if (mode === 'Agenda' && (day.getMonth() !== date.getMonth() || !byDay.has(key)))
              return null
            return (
              <div key={key} className={today === key ? 'today' : ''}>
                <small className="font-mono">{format(day, 'EEE d')}</small>
                {(byDay.get(key) || []).map((e, i) => (
                  <button
                    key={i}
                    data-kind={e.type}
                    data-late={!e.done && e.date < today}
                    onClick={() =>
                      e.id
                        ? open(e.id)
                        : navigate(
                            '/app' +
                              base +
                              '/projects/' +
                              e.projectId +
                              (e.type === 'Milestone' ? '?tab=Milestones' : ''),
                          )
                    }
                  >
                    {e.type} · {e.name}
                    {e.done ? ' ✓' : ''}
                  </button>
                ))}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
export function Tools() {
  const { online, palette, mentions, add } = useWork(),
    { can, projects } = useSpace()
  const unread = mentions.filter((m) => !m.isRead).length
  return (
    <div className="tools">
      <span
        className={online ? 'connection' : 'connection fallback'}
        title={online ? 'Updates connected' : 'Refreshing every 30 seconds'}
      >
        {online ? 'Live' : 'Reconnecting · Polling'}
      </span>
      <button
        aria-label="Search workspace"
        title="Search workspace (Ctrl+K)"
        onClick={() => palette('search')}
      >
        <Search />
        <span>Search</span>
      </button>
      {can('tasks.manage') && projects.some((p) => p.status !== 'Archived') && (
        <button aria-label="Quick create task" onClick={() => add()}>
          <Plus />
        </button>
      )}
      <button aria-label={'Mentions, ' + unread + ' unread'} onClick={() => palette('mentions')}>
        <AtSign />
        {unread || ''}
      </button>
      <NotificationBell />
      <ThemeToggle />
    </div>
  )
}
export function Command({ close }) {
  const { base, can, projects } = useSpace(),
    { command, open, add, mentions, mentionQuery } = useWork()
  const [q, set] = useState(''),
    [term, search] = useState(''),
    [page, setPage] = useState(1)
  const navigate = useNavigate(),
    write = useWrite()
  useEffect(() => {
    const timer = setTimeout(() => {
      search(q.trim())
      setPage(1)
    }, 250)
    return () => clearTimeout(timer)
  }, [q])
  const query = useData(base + '/search?q=' + encodeURIComponent(term) + '&page=' + page, !!term)
  function jump(path) {
    close()
    navigate(path)
  }
  return command === 'mentions' ? (
    <Modal title="Mentions" description="Recent comments that mention you." close={close}>
      {mentionQuery.error || !mentionQuery.data ? (
        <Pending query={mentionQuery} />
      ) : (
        !mentions.length && <p>No mentions yet.</p>
      )}
      {mentions.map((m) => (
        <button
          key={m._id}
          className="linkedTask"
          onClick={async () => {
            close()
            open(m.resourceId)
            try {
              await write(base + '/mentions/' + m._id, {}, 'PATCH')
            } catch (e) {
              toast.error(e.message)
            }
          }}
        >
          {!m.isRead ? 'New · ' : ''}
          {m.title}
        </button>
      ))}
    </Modal>
  ) : (
    <Modal title="Search workspace" description="Find tasks, projects and teammates." close={close}>
      <input
        type="search"
        aria-label="Search workspace"
        placeholder="Type a name or task number"
        maxLength={80}
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      {!term ? (
        <>
          {can('tasks.manage') && (
            <>
              {projects.some((p) => p.status !== 'Archived') && (
                <button
                  className="linkedTask"
                  onClick={() => {
                    close()
                    add()
                  }}
                >
                  New task
                </button>
              )}
              <button
                className="linkedTask"
                onClick={() => jump('/app' + base + '/projects?new=1')}
              >
                New project
              </button>
            </>
          )}
          {[
            'dashboard',
            'tasks',
            'board',
            'calendar',
            'team',
            'projects',
            ...(can('analytics.read') ? ['analytics'] : []),
          ].map((p) => (
            <button
              key={p}
              className="linkedTask capitalize"
              onClick={() => jump('/app' + base + '/' + p)}
            >
              {p}
            </button>
          ))}
          <button className="linkedTask" onClick={() => jump('/workspaces')}>
            Switch workspace
          </button>
        </>
      ) : query.error || !query.data ? (
        <Pending query={query} />
      ) : (
        <>
          {!query.data.results.length && <p>No matches.</p>}
          {query.data.results.map((r) => (
            <button
              className="linkedTask"
              key={r.id}
              onClick={() => {
                if (r.type === 'Task') {
                  close()
                  open(r.id)
                } else
                  jump(
                    '/app' +
                      base +
                      (r.type === 'Member' ? '/team?member=' + r.id : '/projects/' + r.id),
                  )
              }}
            >
              {r.type} · {r.name}
            </button>
          ))}
          <div className="spread">
            {page > 1 && <button onClick={() => setPage(page - 1)}>Previous</button>}
            {query.data.more && <button onClick={() => setPage(page + 1)}>Next</button>}
          </div>
        </>
      )}
    </Modal>
  )
}
