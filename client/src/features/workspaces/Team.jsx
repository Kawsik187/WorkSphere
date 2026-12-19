import { useWork } from '../tasks/work'
import { useSearchParams } from 'react-router-dom'
import { useState } from 'react'
import { toast } from 'sonner'
import { Modal } from '../../components/ui'
import { Action, useSpace, useWrite } from './context'
export default function Team() {
  const { people, projects, base, can, pending = [] } = useSpace(),
    write = useWrite()
  const { tasks, open, project } = useWork()
  const [params, setParams] = useSearchParams()
  const view = (member) => setParams(member ? { member } : {}, { replace: true })
  const selected = people.find((p) => p._id === params.get('member'))
  const work = new Map()
  for (const t of tasks) {
    if (!t.assigneeId || t.status === 'Completed' || project(t.projectId)?.status === 'Archived')
      continue
    if (!work.has(t.assigneeId)) work.set(t.assigneeId, [])
    work.get(t.assigneeId).push(t)
  }
  const assignments = work.get(selected?.userId) || []
  const [department, selectDepartment] = useState('')
  const [search, setSearch] = useState(''),
    [role, setRole] = useState(''),
    [dialog, show] = useState(null)
  const manage = can('members.manage')
  const results = people.filter(
    (p) =>
      (!role || role === p.role) &&
      (!department || p.department === department) &&
      [p.name, p.department, p.designation, ...p.skills]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase()),
  )
  const close = () => show(null)
  const actions = {
    remove: 'Remove member',
    edit: 'Change role',
    cancel: 'Cancel invitation',
    resend: 'Resend invitation',
  }
  async function confirm(data) {
    const { op, item } = dialog
    const path = base + (['remove', 'edit'].includes(op) ? '/members/' : '/invitations/') + item._id
    if (op === 'edit') await write(path, data, 'PATCH')
    else if (op === 'resend') await write(path + '/resend')
    else await write(path, {}, 'DELETE')
    close()
    toast.success('Team updated')
  }
  return (
    <>
      <section className="panel">
        <div className="pair">
          <label>
            Search members
            <input
              type="search"
              placeholder="Name, department or skill"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">All roles</option>
              <option>Owner</option>
              <option>Manager</option>
              <option>Employee</option>
            </select>
          </label>
        </div>
        <label className="block mt-3">
          Department
          <select value={department} onChange={(e) => selectDepartment(e.target.value)}>
            <option value="">All departments</option>
            {[...new Set(people.map((p) => p.department).filter(Boolean))].map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        {!results.length && <p className="mt-6">No matching members.</p>}
        {results.map((p) => (
          <div className="spaceChoice teamRow" key={p._id}>
            <span className="avatar">{p.name?.[0]}</span>
            <div className="grow min-w-0">
              <button className="accent" onClick={() => view(p._id)}>
                {p.name}
              </button>{' '}
              <span className="role">{p.role}</span>
              <small>{[p.email, p.department, p.designation].filter(Boolean).join(' · ')}</small>
              <small>
                {p.weeklyCapacityHours} h/week ·{' '}
                {projects.filter((t) => t.memberIds.includes(p.userId)).length} visible projects ·{' '}
                {work.get(p.userId)?.length || 0} open tasks
              </small>
              {p.skills.length > 0 && <small>{p.skills.join(', ')}</small>}
            </div>
            {manage && p.role !== 'Owner' && (
              <div className="row">
                <button className="btn" onClick={() => show({ op: 'edit', item: p })}>
                  Change role
                </button>
                <button className="danger" onClick={() => show({ op: 'remove', item: p })}>
                  Remove
                </button>
              </div>
            )}
          </div>
        ))}
      </section>
      {manage && (
        <section className="panel mt-5">
          <h2>Pending invitations</h2>
          {!pending.length && <p className="muted">No pending invitations.</p>}
          {pending.map((i) => (
            <div className="spaceChoice teamRow" key={i._id}>
              <div className="grow min-w-0">
                <b>{i.email}</b>
                <small>
                  {i.role} ·{' '}
                  {new Date(i.expiresAt) < new Date()
                    ? 'Expired'
                    : 'Expires ' + new Date(i.expiresAt).toLocaleDateString()}
                </small>
              </div>
              <div className="row">
                <button className="btn" onClick={() => show({ op: 'resend', item: i })}>
                  Resend
                </button>
                <button className="danger" onClick={() => show({ op: 'cancel', item: i })}>
                  Cancel
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
      {selected && (
        <Modal
          title={selected.name}
          description={selected.role + ' · ' + selected.status}
          close={() => view(null)}
        >
          <p>{[selected.designation, selected.department].filter(Boolean).join(' · ')}</p>
          <p>{selected.skills.join(', ') || 'No skills listed'}</p>
          <p>
            {selected.weeklyCapacityHours} hours/week · {selected.relevantExperience ?? '—'} years
            of experience
          </p>
          <h3 className="mt-5">Visible open work</h3>
          <small>
            {assignments.reduce((sum, t) => sum + (t.remainingHours ?? t.estimatedHours ?? 0), 0)}{' '}
            known hours ·{' '}
            {assignments.filter((t) => t.estimatedHours == null && t.remainingHours == null).length}{' '}
            missing estimates
          </small>
          {assignments.map((t) => (
            <button
              className="linkedTask"
              key={t._id}
              onClick={() => {
                view(null)
                open(t._id)
              }}
            >
              {t.title} · {t.dueDate || 'Unscheduled'}
            </button>
          ))}
        </Modal>
      )}
      {dialog && (
        <Modal
          title={actions[dialog.op] + '?'}
          description={
            (dialog.item.email || dialog.item.name) +
            (dialog.op === 'remove'
              ? ' will lose access immediately. Incomplete tasks will be unassigned.'
              : '')
          }
          close={close}
        >
          <Action
            label="Confirm"
            danger={['remove', 'cancel'].includes(dialog.op)}
            perform={confirm}
          >
            {dialog.op === 'edit' && (
              <label>
                New role
                <select name="role" defaultValue={dialog.item.role}>
                  <option>Employee</option>
                  <option>Manager</option>
                </select>
              </label>
            )}
          </Action>
        </Modal>
      )}
    </>
  )
}
