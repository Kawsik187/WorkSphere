import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { toast } from 'sonner'
import { api } from '../../services/api'
import { useSpace, useData, Pending } from '../workspaces/context'

export function Cards({ values, className = '' }) {
  return (
    <div className={'saasGrid ' + className}>
      {Object.entries(values).map(([k, v]) => (
        <section key={k} className="panel">
          <small>{k}</small>
          <h2>{v}</h2>
        </section>
      ))}
    </div>
  )
}
export function Pager({ page, set, more }) {
  return (
    <div className="spread">
      <button className="btn" disabled={page <= 1} onClick={() => set(page - 1)}>
        Previous
      </button>
      <small>Page {page}</small>
      <button className="btn" disabled={!more} onClick={() => set(page + 1)}>
        Next
      </button>
    </div>
  )
}
const when = (t) => new Date(t).toLocaleString()
function Detail({ id, close, person }) {
  const { base } = useSpace(),
    q = useData(base + '/audit-logs/' + id),
    row = q.data
  return (
    <Dialog.Root open onOpenChange={() => close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content className="taskDrawer planning">
          <Dialog.Close className="btn">Close</Dialog.Close>
          <Dialog.Title>Audit event</Dialog.Title>
          <Dialog.Description>Read-only workspace record</Dialog.Description>
          {!row || q.error ? (
            <Pending query={q} />
          ) : (
            <>
              <h2>{row.action}</h2>
              <span>
                {when(row.timestamp)} · {row.severity}
              </span>
              <p>Actor · {person(row.actorId)}</p>
              <p>Resource · {row.resourceType}</p>
              {Object.entries(row.metadata || {}).map(([k, v]) => (
                <p key={k}>
                  {k} · {String(v)}
                </p>
              ))}
              <small className="font-mono">Event ID · {row._id}</small>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export default function Security() {
  const { base, people, space } = useSpace()
  const [filters, set] = useState({}),
    [page, go] = useState(1),
    [id, select] = useState()
  const advanced = space.features.includes('Advanced audit filters')
  const update = (k) => (e) => {
    go(1)
    set({ ...filters, [k]: e.target.value })
  }
  const params = new URLSearchParams(Object.entries({ ...filters, page }).filter(([, v]) => v))
  const overview = useData(base + '/security/overview'),
    logs = useData(base + '/audit-logs?' + params)
  const person = (id) =>
    id ? people.find((p) => p.userId === id)?.name || 'Former member' : 'System'
  const data = overview.data
  async function download() {
    try {
      const blob = await api('tenants' + base + '/audit-logs.csv?' + params)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = 'workspace-audit.csv'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 10000)
      overview.refetch()
      logs.refetch()
    } catch (e) {
      toast.error(e.message)
    }
  }
  return (
    <div className="planning">
      {overview.error || !data ? (
        <Pending query={overview} />
      ) : (
        <>
          <small>Current membership and events in the last 30 days</small>
          <Cards
            values={{
              'Active members': data.members,
              Events: data.events,
              'Membership changes': data.changes,
              'Role changes': data.roles,
              'Access denied': data.denied,
            }}
          />
          <details className="panel">
            <summary>Recent security activity</summary>
            {data.recent.map((r) => (
              <button key={r._id} className="linkedTask" onClick={() => select(r._id)}>
                {when(r.timestamp)} · {r.action} · {person(r.actorId)}
              </button>
            ))}
          </details>
        </>
      )}
      <section className="panel planning">
        <div className="spread">
          <h2>Audit log</h2>
          <button className="btn" disabled={!logs.data?.rows.length} onClick={download}>
            Export audit CSV
          </button>
        </div>
        <div className="saasFilters">
          <label>
            Search events
            <input
              type="search"
              maxLength={80}
              onChange={update('q')}
              placeholder="Action or resource"
            />
          </label>
          <label>
            Severity
            <select onChange={update('severity')}>
              <option value="">All levels</option>
              {['info', 'warning', 'high', 'critical'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Event type
            <select value={filters.action || ''} onChange={update('action')}>
              <option value="">All actions</option>
              {logs.data?.actions.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          {advanced && (
            <>
              <label>
                Actor
                <select onChange={update('actor')}>
                  <option value="">All actors</option>
                  {people.map((p) => (
                    <option value={p.userId} key={p.userId}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                From (UTC)
                <input type="date" onChange={update('from')} />
              </label>
              <label>
                Through (UTC)
                <input type="date" onChange={update('to')} />
              </label>
            </>
          )}
        </div>
        <small>
          Export includes up to 5,000 matching records.
          {!advanced && ' Enterprise adds actor and date filters.'}
        </small>
        {logs.error || !logs.data ? (
          <Pending query={logs} />
        ) : (
          <>
            {logs.data.report?.length > 0 && (
              <div>
                <h3>All matching events by severity</h3>
                <Cards values={Object.fromEntries(logs.data.report.map((r) => [r._id, r.count]))} />
              </div>
            )}
            {!logs.data.rows.length ? (
              <p>No matching audit events.</p>
            ) : (
              <div className="saasTable">
                <table>
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Time</th>
                      <th>Severity</th>
                      <th>Actor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.data.rows.map((r) => (
                      <tr key={r._id}>
                        <td>
                          <button className="accent" onClick={() => select(r._id)}>
                            {r.action}
                          </button>
                        </td>
                        <td>{when(r.timestamp)}</td>
                        <td>
                          <span className="role">{r.severity}</span>
                        </td>
                        <td>{person(r.actorId)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pager page={page} set={go} more={logs.data.more} />
          </>
        )}
      </section>
      {id && <Detail id={id} person={person} close={() => select(null)} />}
    </div>
  )
}
