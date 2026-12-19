import { useState } from 'react'
import { Bell } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import { api } from '../../services/api'
import { useSpace, useData, useWrite, Pending, Action } from '../workspaces/context'
import { useWork } from '../tasks/work'

function Items({ rows, close }) {
  const { base, can } = useSpace(),
    { open } = useWork(),
    write = useWrite(),
    navigate = useNavigate()
  async function visit(n, readOnly) {
    try {
      await write(base + '/notifications/' + n._id + '/read', {}, 'PATCH')
      if (readOnly) return
      if (n.resourceType === 'task') {
        await api('tenants' + base + '/tasks/' + n.resourceId)
        close?.()
        open(n.resourceId)
        return
      }
      if (n.projectId) await api('tenants' + base + '/projects/' + n.projectId)
      close?.()
      navigate(
        n.type === 'security'
          ? '/app'
          : '/app' +
              base +
              '/' +
              (n.projectId
                ? 'projects/' + n.projectId
                : n.type === 'billing' && can('billing.manage')
                  ? 'billing'
                  : n.type === 'invitation' && can('members.manage')
                    ? 'team'
                    : 'workload'),
      )
    } catch (e) {
      toast.error(e.message)
    }
  }
  return (
    <>
      {!rows.length && <p>No notifications here.</p>}
      {rows.map((n) => (
        <div className="noticeItem" key={n._id} data-unread={!n.isRead}>
          <button onClick={() => visit(n)}>
            <small>
              {n.isRead ? '' : '● '}
              {n.priority} · {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
            </small>
            <span>
              {n.title}
              {n.items > 1 ? ' (' + n.items + ')' : ''}
            </span>
            {n.message && <small>{n.message}</small>}
          </button>
          {!n.isRead && (
            <button className="accent" onClick={() => visit(n, true)}>
              Mark read
            </button>
          )}
        </div>
      ))}
    </>
  )
}
export function NotificationBell() {
  const { base } = useSpace()
  const query = useData(base + '/notifications')
  const [show, set] = useState(false)
  const count = query.data?.unread
  return (
    <div
      className="noticeBell"
      onKeyDown={(e) => {
        if (e.key === 'Escape') set(false)
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false)
      }}
    >
      <button
        aria-expanded={show}
        aria-label={'Notifications, ' + (count ?? 0) + ' unread'}
        onClick={() => set(!show)}
      >
        <Bell />
        {count || ''}
      </button>
      {show && (
        <section className="panel noticeMenu">
          <div className="spread" style={{ padding: '4px 10px 8px', borderBottom: '1px solid var(--line)' }}>
            <small>Notifications</small>
            <Link className="accent" to={'/app' + base + '/notifications'} onClick={() => set(false)}>
              All notifications →
            </Link>
          </div>
          {query.error || !query.data ? (
            <Pending query={query} />
          ) : (
            <Items rows={query.data.rows.slice(0, 5)} close={() => set(false)} />
          )}
        </section>
      )}
    </div>
  )
}
export function Preferences() {
  const { base, space } = useSpace(),
    write = useWrite()
  const path = base + '/notifications/preferences',
    query = useData(path),
    p = query.data
  if (query.error || !p) return <Pending query={query} />
  return (
    <section className="panel planning">
      <h2>Notification preferences</h2>
      <small>
        Critical alerts always arrive immediately. Quiet hours delay other alerts until the next end
        hour in {space.timezone}. Digests summarize unread items after 08:00.
      </small>
      <Action
        label="Save preferences"
        perform={async (v) => {
          await write(
            path,
            {
              important: !!v.important,
              general: !!v.general,
              digest: !!v.digest,
              quiet: !!v.quiet,
              start: Number(v.start),
              end: Number(v.end),
            },
            'PATCH',
          )
          toast.success('Preferences saved')
        }}
      >
        {Object.entries({
          important: 'Important alerts and mentions',
          general: 'General updates',
          digest: 'Daily email digest',
          quiet: 'Quiet hours',
        }).map(([k, label]) => (
          <label className="checkMember" key={k}>
            <input name={k} type="checkbox" defaultChecked={p[k]} />
            {label}
          </label>
        ))}
        <div className="pair">
          {['start', 'end'].map((k) => (
            <label key={k}>
              Quiet hours {k}
              <select name={k} defaultValue={p[k]}>
                {Array.from({ length: 24 }, (_, i) => (
                  <option key={i} value={i}>
                    {i}:00
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </Action>
    </section>
  )
}
export function Notifications() {
  const { base } = useSpace(),
    write = useWrite()
  const [priority, set] = useState(''),
    [read, filter] = useState(''),
    [page, go] = useState(1)
  const query = useData(
    base +
      '/notifications?' +
      new URLSearchParams({ page, ...(priority && { priority }), ...(read && { read }) }),
  )
  return (
    <section className="planning panel">
      <div className="toolbar">
        <select
          aria-label="Notification priority"
          value={priority}
          onChange={(e) => {
            set(e.target.value)
            go(1)
          }}
        >
          <option value="">All priorities</option>
          {['Critical', 'Important', 'General'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Read status"
          value={read}
          onChange={(e) => {
            filter(e.target.value)
            go(1)
          }}
        >
          <option value="">All messages</option>
          <option value="read">Read</option>
          <option value="unread">Unread</option>
        </select>
        <button
          className="btn"
          disabled={!query.data?.unread}
          onClick={async () => {
            try {
              await write(base + '/notifications/read-all', {}, 'PATCH')
              go(1)
              toast.success('All marked read')
            } catch (e) {
              toast.error(e.message)
            }
          }}
        >
          Mark all read
        </button>
        <Link className="accent" to={'/app' + base + '/preferences'}>
          Preferences
        </Link>
      </div>
      {query.error || !query.data ? (
        <Pending query={query} />
      ) : (
        <>
          <h2>{query.data.unread} unread</h2>
          <Items rows={query.data.rows} />
          <div className="spread">
            <button className="btn" disabled={page === 1} onClick={() => go(page - 1)}>
              Previous
            </button>
            <button className="btn" disabled={!query.data.more} onClick={() => go(page + 1)}>
              Next
            </button>
          </div>
        </>
      )}
    </section>
  )
}
