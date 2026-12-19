import { useState } from 'react'
import { toast } from 'sonner'
import { useSpace, useData, useWrite, Pending, Action } from '../workspaces/context'
import { priorities, statuses } from '../tasks/work'
const triggers = {
  created: 'Task created',
  assigned: 'Task assigned',
  status: 'Task status changed',
  overdue: 'Task becomes overdue',
  risk: 'Project risk reaches threshold',
}
const actions = {
  notify: 'Notify me',
  manager: 'Notify project manager',
  label: 'Add label',
  priority: 'Change priority',
}
const templates = [
  {
    name: 'Escalate overdue work',
    trigger: 'overdue',
    conditions: { priorities: ['High', 'Urgent'] },
    actions: { type: 'manager' },
  },
  {
    name: 'Label new tasks',
    trigger: 'created',
    conditions: {},
    actions: { type: 'label', value: 'Triage' },
  },
  {
    name: 'Review delivery risk',
    trigger: 'risk',
    conditions: { threshold: 60 },
    actions: { type: 'notify' },
  },
]
function Builder({ draft, close }) {
  const { base, projects, people } = useSpace(),
    write = useWrite()
  const [rule, update] = useState(draft)
  const { trigger, conditions: c = {}, actions: a } = rule
  const risk = trigger === 'risk'
  const set = (k, v) => update({ ...rule, [k]: v })
  const condition = (k, v) => set('conditions', { ...c, [k]: v || undefined })
  const project = projects.find((p) => p._id === c.projectId)
  const person = people.find((p) => p.userId === c.assigneeId)
  const summary = [
    project?.name,
    person?.name,
    c.priorities?.join(' or '),
    c.status,
    c.riskLevel,
    risk ? 'score ≥ ' + c.threshold : null,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <section className="panel">
      <div className="spread">
        <h2>{rule._id ? 'Edit rule' : 'Create rule'}</h2>
        <button className="btn" onClick={close}>
          Cancel
        </button>
      </div>
      <Action
        label="Save rule"
        perform={async () => {
          await write(
            base + '/automations' + (rule._id ? '/' + rule._id : ''),
            { name: rule.name, trigger, conditions: c, actions: a, enabled: rule.enabled },
            rule._id ? 'PATCH' : 'POST',
          )
          close()
          toast.success('Rule saved')
        }}
      >
        <label>
          Automation name
          <input
            required
            maxLength={160}
            value={rule.name}
            onChange={(e) => set('name', e.target.value)}
          />
        </label>
        <label>
          WHEN
          <select
            value={trigger}
            onChange={(e) =>
              update({
                ...rule,
                trigger: e.target.value,
                conditions: e.target.value === 'risk' ? { threshold: 60 } : {},
                actions: { type: 'notify' },
              })
            }
          >
            {Object.entries(triggers).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="planning">
          <legend>IF · Optional conditions</legend>
          <label>
            Project
            <select
              value={c.projectId || ''}
              onChange={(e) => condition('projectId', e.target.value)}
            >
              <option value="">All accessible projects</option>
              {projects
                .filter((p) => p.status !== 'Archived')
                .map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          {risk ? (
            <>
              <label>
                Minimum score
                <input
                  required
                  type="number"
                  min="0"
                  max="100"
                  value={c.threshold}
                  onChange={(e) => set('conditions', { ...c, threshold: +e.target.value })}
                />
              </label>
              <label>
                Risk level
                <select
                  value={c.riskLevel || ''}
                  onChange={(e) => condition('riskLevel', e.target.value)}
                >
                  <option value="">Any level</option>
                  {['Low', 'Medium', 'High', 'Critical'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <>
              <div className="toolbar">
                {priorities.map((v) => (
                  <label className="checkMember" key={v}>
                    <input
                      type="checkbox"
                      checked={!!c.priorities?.includes(v)}
                      onChange={(e) =>
                        condition(
                          'priorities',
                          e.target.checked
                            ? [...(c.priorities || []), v]
                            : c.priorities.filter((p) => p !== v),
                        )
                      }
                    />
                    {v}
                  </label>
                ))}
              </div>
              <div className="pair">
                <label>
                  Task status
                  <select
                    value={c.status || ''}
                    onChange={(e) => condition('status', e.target.value)}
                  >
                    <option value="">Any status</option>
                    {statuses.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Assignee
                  <select
                    value={c.assigneeId || ''}
                    onChange={(e) => condition('assigneeId', e.target.value)}
                  >
                    <option value="">Any assignee</option>
                    {people.map((p) => (
                      <option key={p.userId} value={p.userId}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}
        </fieldset>
        <label>
          THEN
          <select
            value={a.type}
            onChange={(e) =>
              set('actions', {
                type: e.target.value,
                ...(e.target.value === 'priority' ? { value: 'High' } : {}),
              })
            }
          >
            {Object.entries(actions)
              .filter(([k]) => !risk || ['notify', 'manager'].includes(k))
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </select>
        </label>
        {a.type === 'priority' && (
          <label>
            New priority
            <select
              value={a.value}
              onChange={(e) => set('actions', { ...a, value: e.target.value })}
            >
              {priorities.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        )}
        {a.type === 'label' && (
          <label>
            Label
            <input
              required
              maxLength={40}
              value={a.value || ''}
              onChange={(e) => set('actions', { ...a, value: e.target.value })}
            />
          </label>
        )}
        <label className="checkMember">
          <input
            type="checkbox"
            checked={rule.enabled}
            onChange={(e) => set('enabled', e.target.checked)}
          />
          Enabled
        </label>
        <p className="note">
          {triggers[trigger]} · {summary || 'Any match'} → {actions[a.type]} {a.value}
        </p>
      </Action>
    </section>
  )
}
export default function Automations() {
  const { base } = useSpace(),
    write = useWrite(),
    path = base + '/automations',
    query = useData(path)
  const [draft, edit] = useState()
  if (query.error || !query.data) return <Pending query={query} />
  const { rules, history, count, limit } = query.data
  async function change(r, remove) {
    if (remove && !confirm('Delete this rule?')) return
    try {
      await write(
        path + '/' + r._id + (remove ? '' : '/enabled'),
        remove ? {} : { enabled: !r.enabled },
        remove ? 'DELETE' : 'PATCH',
      )
      toast.success(remove ? 'Rule deleted' : 'Rule updated')
    } catch (e) {
      toast.error(e.message)
    }
  }
  return (
    <div className="planning">
      <p>
        {count} of {limit} workspace rules used · You manage your own rules.
      </p>
      {!limit && (
        <p className="notice">
          Upgrade the workspace to enable automation rules. Existing rules are paused.
        </p>
      )}
      {!draft ? (
        <div className="toolbar">
          {templates.map((t) => (
            <button
              disabled={count >= limit}
              className="btn"
              key={t.name}
              onClick={() => edit({ ...t, enabled: true })}
            >
              {t.name}
            </button>
          ))}
          <button
            className="btn primary"
            disabled={count >= limit}
            onClick={() =>
              edit({
                name: '',
                trigger: 'created',
                enabled: true,
                conditions: {},
                actions: { type: 'notify' },
              })
            }
          >
            New rule
          </button>
        </div>
      ) : (
        <Builder key={draft._id || 'new'} draft={draft} close={() => edit(null)} />
      )}
      {!rules.length && <p>No rules yet.</p>}
      {rules.map((r) => (
        <div className="panel spread" key={r._id}>
          <div>
            <b>{r.name}</b>
            <small>
              {triggers[r.trigger]} → {actions[r.actions.type]}
            </small>
          </div>
          <div className="toolbar">
            <button className="btn" onClick={() => change(r, false)}>
              {r.enabled ? 'Disable' : 'Enable'}
            </button>
            <button className="btn" onClick={() => edit({ ...r })}>
              Edit
            </button>
            <button className="danger" onClick={() => change(r, true)}>
              Delete
            </button>
          </div>
        </div>
      ))}
      <section className="panel planning">
        <h2>Execution history</h2>
        {!history.length && <p>No executions yet.</p>}
        {history.map((e) => (
          <div className="planEventRow" key={e._id}>
            <b>
              {rules.find((r) => r._id === e.ruleId)?.name} · {e.status}
            </b>
            <small>
              {triggers[e.trigger]} · {e.message} · {new Date(e.createdAt).toLocaleString()}
            </small>
          </div>
        ))}
      </section>
    </div>
  )
}
