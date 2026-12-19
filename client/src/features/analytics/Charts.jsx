import { useId } from 'react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
} from 'recharts'
import { statuses } from '../tasks/work'

const palette = [
  'var(--secondary)',
  'var(--line-strong)',
  'var(--brand)',
  'var(--warning)',
  'var(--success)',
]
const series = {
  created: ['Created', 'var(--ink)'],
  completed: ['Completed', 'var(--success)'],
  overdue: ['Overdue', 'var(--danger)'],
  activity: ['Actions', 'var(--brand)'],
}
const tip = {
  contentStyle: {
    background: 'var(--surface)',
    border: '1px solid var(--line)',
    borderRadius: 'var(--round-sm)',
    boxShadow: 'var(--shadow-float)',
    fontSize: 12,
  },
  itemStyle: { color: 'var(--ink)' },
  cursor: { fill: 'var(--surface-2)' },
}
export const shortDate = (date) =>
  new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export function Panel({ title, subtitle, action, children }) {
  return (
    <section className="panel">
      <div className="spread">
        <h2>{title}</h2>
        {action}
      </div>
      {subtitle && <small>{subtitle}</small>}
      {children}
    </section>
  )
}
export function Empty({ children }) {
  return <p className="insightEmpty">{children}</p>
}
export function Trend({ title, rows, keys, bars = false, subtitle }) {
  const id = useId()
  const Chart = bars ? BarChart : AreaChart
  return (
    <Panel
      title={title}
      subtitle={subtitle}
      action={
        <div className="seriesKeys">
          {keys.map((key) => (
            <span key={key}>
              <i style={{ background: series[key][1] }} />
              {series[key][0]}
            </span>
          ))}
        </div>
      }
    >
      {!rows.some((d) => keys.some((k) => d[k])) ? (
        <Empty>
          No {keys[0] === 'overdue' ? 'outstanding late deadlines' : 'events'} in this range.
        </Empty>
      ) : (
        <>
          <div className="plot">
            <ResponsiveContainer width="100%" height={210} minWidth={0}>
              <Chart data={rows} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  {keys.map((key) => (
                    <linearGradient key={key} id={id + key} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={series[key][1]} stopOpacity={0.14} />
                      <stop offset="100%" stopColor={series[key][1]} stopOpacity={0.01} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={shortDate}
                  minTickGap={24}
                  axisLine={false}
                  tickLine={false}
                  tickMargin={10}
                  tick={{ fill: 'var(--muted)', fontSize: 11 }}
                />
                <YAxis
                  width={30}
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--muted)', fontSize: 11 }}
                />
                <Tooltip {...tip} labelFormatter={shortDate} />
                {keys.map((key) =>
                  bars ? (
                    <Bar
                      key={key}
                      dataKey={key}
                      name={series[key][0]}
                      fill={series[key][1]}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                      isAnimationActive={false}
                    />
                  ) : (
                    <Area
                      key={key}
                      type="linear"
                      dataKey={key}
                      name={series[key][0]}
                      stroke={series[key][1]}
                      strokeWidth={2}
                      fill={'url(#' + id + key + ')'}
                      dot={rows.length <= 7}
                      isAnimationActive={false}
                    />
                  ),
                )}
              </Chart>
            </ResponsiveContainer>
          </div>
          <details>
            <summary>View data</summary>
            <div className="chartTable">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    {keys.map((k) => (
                      <th key={k}>{series[k][0]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.date}>
                      <td>{row.date}</td>
                      {keys.map((k) => (
                        <td key={k}>{row[k]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </Panel>
  )
}
export function Distribution({ data, risk = false }) {
  const values = risk ? data.riskLevels : data.statuses
  const rows = (risk ? Object.keys(values) : statuses).map((name, i) => ({
    name,
    value: values[name] || 0,
    fill:
      (risk &&
        {
          High: 'var(--brand)',
          Critical: 'var(--danger)',
          Medium: 'var(--warning)',
          Low: 'var(--success)',
          Unassessed: 'var(--line-strong)',
        }[name]) ||
      palette[i % 5],
  }))
  const count = risk ? data.totals.projects : data.totals.total
  return (
    <Panel
      title={risk ? 'Project risk' : 'Task status'}
      subtitle={risk ? 'Latest stored assessments' : 'Distribution by stage'}
    >
      {!count ? (
        <Empty>No matching {risk ? 'projects' : 'tasks'}.</Empty>
      ) : (
        <div className="distribution">
          <div className="taskRing">
            <ResponsiveContainer width="100%" height={175} minWidth={0}>
              <PieChart>
                <Pie
                  data={rows.filter((r) => r.value)}
                  dataKey="value"
                  innerRadius="71%"
                  outerRadius="98%"
                  stroke="var(--surface)"
                  strokeWidth={3}
                  isAnimationActive={false}
                />
                <Tooltip {...tip} />
              </PieChart>
            </ResponsiveContainer>
            <div>
              <b>{count}</b>
              <small>{risk ? 'Projects' : 'Tasks'}</small>
            </div>
          </div>
          <div>
            {rows.map((r) => (
              <div key={r.name}>
                <i style={{ background: r.fill }} />
                {r.name}
                <b>{r.value}</b>
              </div>
            ))}
          </div>
        </div>
      )}
      {risk && values.Unassessed > 0 && (
        <small>Unassessed projects have no recorded risk level yet.</small>
      )}
    </Panel>
  )
}
export function Effort({ totals: t }) {
  const max = Math.max(1, t.estimated, t.actual)
  return (
    <Panel title="Estimated vs actual" subtitle="Hours recorded on matching tasks">
      {['Estimated', 'Actual'].map((s, i) => {
        const n = i ? t.actual : t.estimated,
          missing = i ? t.missingActual : t.missingEstimate
        return (
          <div className="effort" key={s}>
            <div className="spread">
              {s}
              <b>{missing === t.total ? '—' : +n.toFixed(2) + ' h'}</b>
            </div>
            <meter aria-label={s + ' hours'} value={n} max={max} />
            <small>
              {missing} of {t.total} tasks missing hours
            </small>
          </div>
        )
      })}
    </Panel>
  )
}
