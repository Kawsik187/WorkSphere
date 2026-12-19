import { useState } from 'react'
import { Link, NavLink, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, XAxis, YAxis, Tooltip } from 'recharts'
import { toast } from 'sonner'
import { api } from '../../services/api'
import { useAuth } from '../../context/Account'
import { Logo, Modal, ThemeToggle } from '../../components/ui'
import { Pending, Action } from '../workspaces/context'
import { Cards, Pager } from './Security'
import { Usage } from './Billing'
import '../intelligence/planning.css'
import '../tasks/delivery.css'
import '../workspaces/workspace.css'
const links = {
  dashboard: 'Overview',
  tenants: 'Organizations',
  subscriptions: 'Subscriptions',
  security: 'Security events',
  'system-health': 'System health',
}
function useAdmin(path) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['platform', user._id, path],
    queryFn: () => api('admin/' + path),
    gcTime: 0,
    refetchInterval: 30000,
    retry: false,
  })
}
function Overview() {
  const q = useAdmin('dashboard'),
    d = q.data
  if (q.error || !d) return <Pending query={q} />
  const rows = Object.entries(d.distribution).map(([plan, count]) => ({ plan, count }))
  return (
    <>
      <Cards
        className="kpiGrid4"
        values={{
          Organizations: d.total,
          Active: d.active,
          Suspended: d.suspended,
          Users: d.users,
          'New in 30 days': d.registrations,
          'Active paid plans': d.paid,
          'Stripe test MRR': '₹' + d.testMRR.toLocaleString('en-IN'),
          'Failed payments · 30 days': d.failures,
        }}
      />
      <section className="panel planning">
        <h2>Subscriptions by plan</h2>
        <small>
          Includes demo workspaces. Monthly recurring revenue uses active Stripe test records only.
        </small>
        <ResponsiveContainer width="100%" height={210}>
          <BarChart data={rows} margin={{ top: 12, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
            <XAxis
              dataKey="plan"
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
            />
            <Tooltip
              cursor={{ fill: 'var(--surface-2)' }}
              contentStyle={{
                background: 'var(--surface)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--round-sm)',
                boxShadow: 'var(--shadow-float)',
                fontSize: 12,
              }}
              itemStyle={{ color: 'var(--ink)' }}
            />
            <Bar dataKey="count" fill="var(--brand)" radius={[4, 4, 0, 0]} maxBarSize={48} />
          </BarChart>
        </ResponsiveContainer>
        <div className="toolbar">
          {rows.map((r) => (
            <Link className="btn" key={r.plan} to={'/admin/subscriptions?plan=' + r.plan}>
              {r.plan} · {r.count}
            </Link>
          ))}
        </div>
      </section>
    </>
  )
}
function Directory({ billing }) {
  const client = useQueryClient(),
    [params, setParams] = useSearchParams(),
    [selected, set] = useState()
  const page = Number(params.get('page') || 1)
  const change = (k, v) => {
    const next = new URLSearchParams(params)
    if (k !== 'page') next.delete('page')
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }
  const q = useAdmin('tenants?' + params)
  const options = (key, title, values) => (
    <select
      aria-label={title}
      value={params.get(key) || ''}
      onChange={(e) => change(key, e.target.value)}
    >
      <option value="">{title}</option>
      {values.map((v) => (
        <option key={v}>{v}</option>
      ))}
    </select>
  )
  const suspend = selected?.status === 'active'
  async function submit({ reason }) {
    const status = suspend ? 'suspended' : 'active'
    await api('admin/tenants/' + selected._id + '/status', { reason, status }, 'PATCH')
    await client.invalidateQueries({ queryKey: ['platform'] })
    set(null)
    await client.invalidateQueries({ queryKey: ['workspace'] })
    toast.success(suspend ? 'Organization suspended' : 'Organization reactivated')
  }
  return (
    <section className="panel planning">
      <div className="saasFilters">
        <input
          aria-label="Find organization"
          type="search"
          placeholder="Name or slug"
          maxLength={80}
          value={params.get('q') || ''}
          onChange={(e) => change('q', e.target.value)}
        />
        {options('status', 'All statuses', ['active', 'suspended'])}
        {options('plan', 'All plans', q.data?.plans || [])}
      </div>
      {q.error || !q.data ? (
        <Pending query={q} />
      ) : (
        <>
          {!q.data.rows.length ? (
            <p>No matching organizations.</p>
          ) : (
            <div className="saasTable">
              <table>
                <thead>
                  <tr>
                    <th>Organization</th>
                    <th>Plan</th>
                    <th>Status</th>
                    <th>{billing ? 'Provider' : 'Members'}</th>
                    <th>{billing ? 'Payment state' : 'Projects'}</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.rows.map((t) => (
                    <tr key={t._id}>
                      <td>
                        <b>{t.name}</b>
                        <small>{t.slug}</small>
                      </td>
                      <td>{t.plan}</td>
                      <td>{t.status}</td>
                      <td>{billing ? t.provider : t.usage.members.count}</td>
                      <td>{billing ? t.billingStatus : t.usage.projects.count}</td>
                      <td>
                        <button className="btn" onClick={() => set(t)}>
                          Review
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager page={page} more={q.data.more} set={(v) => change('page', v)} />
        </>
      )}
      {selected && (
        <Modal
          title={selected.name}
          description={
            'Registered ' +
            new Date(selected.createdAt).toLocaleDateString() +
            ' · ' +
            selected.plan +
            ' · ' +
            selected.billingStatus
          }
          close={() => set(null)}
        >
          <p className="mb-4">
            {selected.owner?.name} · {selected.owner?.email}
          </p>
          <Usage usage={selected.usage} />
          <Action
            danger={suspend}
            label={suspend ? 'Confirm suspension' : 'Confirm reactivation'}
            perform={submit}
          >
            <p>
              {suspend
                ? 'Suspension blocks workspace access and scheduled jobs. Existing data and subscriptions are retained.'
                : 'Access will resume under existing membership and plan limits.'}
            </p>
            <label>
              Administrative reason
              <textarea
                name="reason"
                required
                minLength={5}
                maxLength={300}
                placeholder="Do not include secrets or personal data."
              />
            </label>
          </Action>
        </Modal>
      )}
    </section>
  )
}
function Events() {
  const [page, set] = useState(1),
    q = useAdmin('audit-logs?page=' + page)
  if (q.error || !q.data) return <Pending query={q} />
  return (
    <section className="panel planning">
      {!q.data.rows.length && <p>No platform events.</p>}
      {q.data.rows.map((r) => (
        <div className="saasEventRow" key={r._id}>
          <b>{r.action}</b> · {r.severity}
          <small>
            {new Date(r.createdAt).toLocaleString()} · {r.actorId || 'System'}{' '}
            {r.resourceId && ' · ' + r.resourceId}
          </small>
          {r.reason && <p>{r.reason}</p>}
        </div>
      ))}
      <Pager page={page} more={q.data.more} set={set} />
    </section>
  )
}
function Health() {
  const q = useAdmin('system-health')
  if (q.error || !q.data) return <Pending query={q} />
  const d = q.data
  return (
    <>
      <Cards
        className="kpiGrid4"
        values={{
          MongoDB: d.database,
          'Uptime (s)': d.uptime,
          'Local sockets': d.connections,
          ...d.jobs,
        }}
      />
      <button className="btn" onClick={() => q.refetch()}>
        Refresh health
      </button>
    </>
  )
}
export default function Admin() {
  const { user } = useAuth(),
    { section } = useParams()
  if (user.globalRole !== 'SuperAdmin' || !user.isEmailVerified)
    return <Navigate to="/403" replace />
  if (!Object.hasOwn(links, section)) return <Navigate to="/admin/dashboard" replace />
  return (
    <main className="platform planning">
      <div className="spread">
        <Logo />
        <span className="role">Platform administration</span>
        <div className="row">
          <ThemeToggle />
          <Link className="accent" to="/app">
            My account
          </Link>
        </div>
      </div>
      <nav>
        {Object.entries(links).map(([k, v]) => (
          <NavLink key={k} to={'/admin/' + k}>
            {v}
          </NavLink>
        ))}
      </nav>
      <h1>{links[section]}</h1>
      {section === 'dashboard' ? (
        <Overview />
      ) : section === 'system-health' ? (
        <Health />
      ) : section === 'security' ? (
        <Events />
      ) : (
        <Directory billing={section === 'subscriptions'} />
      )}
    </main>
  )
}
