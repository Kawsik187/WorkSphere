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
import { Bell, Search, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Modal } from '../../components/ui'
import { useSpace, useWrite, useData, Pending } from '../workspaces/context'
import { useWork } from './work'
const dateKey = (date) => format(date, 'yyyy-MM-dd')
export function Calendar({ parent }) {
  const { base, space } = useSpace(),
    { today, open } = useWork(),
    navigate = useNavigate()
  const [mode, setMode] = useState('Month'),
    [date, setDate] = useState(parseISO(today)),
    [mine, setMine] = useState(false)
  const month = mode === 'Month',
    shift = month ? addMonths : addWeeks
  const start = startOfWeek(month ? startOfMonth(date) : date, { weekStartsOn: 1 })
  const end = endOfWeek(month ? endOfMonth(date) : date, { weekStartsOn: 1 })
  const query = useData(base + '/calendar?from=' + dateKey(start) + '&to=' + dateKey(end))
  const events = query.data?.filter(
    (e) =>
      (!parent || e.projectId === parent._id) && (!mine || e.assigneeId === space.member.userId),
  )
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
        </select>
        <button className="btn" aria-pressed={mine} onClick={() => setMine(!mine)}>
          {mine ? 'Show everyone' : 'My deadlines'}
        </button>
      </div>
      <small>{space.timezone} · Tasks, project deadlines and milestones</small>
      {query.error || !events ? (
        <Pending query={query} />
      ) : (
        <div className="calendarGrid">
          {eachDayOfInterval({ start, end }).map((day) => {
            const key = dateKey(day)
            return (
              <div key={key} className={today === key ? 'today' : ''}>
                <small>{format(day, 'EEE d')}</small>
                {events
                  .filter((e) => e.date === key)
                  .map((e, i) => (
                    <button
                      key={i}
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
        {online ? 'Live' : 'Polling'}
      </span>
      <button aria-label="Search workspace" onClick={() => palette('search')}>
        <Search />
        <span>Search Ctrl K</span>
      </button>
      {can('tasks.manage') && projects.some((p) => p.status !== 'Archived') && (
        <button aria-label="Quick create task" onClick={() => add()}>
          <Plus />
        </button>
      )}
      <button aria-label={'Mentions, ' + unread + ' unread'} onClick={() => palette('mentions')}>
        <Bell />
        {unread || ''}
      </button>
    </div>
  )
}
export function Command({ close }) {
  const { base, can, projects } = useSpace(),
    { command, open, add, mentions } = useWork()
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
      {!mentions.length && <p>No mentions yet.</p>}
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
          {['dashboard', 'tasks', 'board', 'calendar', 'team', 'projects'].map((p) => (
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
