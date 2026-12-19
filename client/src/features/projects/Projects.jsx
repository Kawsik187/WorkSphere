import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Folder, Code, Palette, Rocket, Users, Plus, Archive, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Action, useData, useSpace, useWrite, Pending } from '../workspaces/context'
import { ProjectForm } from '../workspaces/Forms'
import { Modal } from '../../components/ui'
import { Tasks, TaskList } from '../tasks/Board'
import { Calendar } from '../tasks/Discovery'
import { useWork, priorities, number, Avatar, Priority } from '../tasks/work'
const icons = { Folder, Code, Design: Palette, Launch: Rocket, Team: Users }
const states = ['Planning', 'Active', 'On Hold', 'Completed']
function Symbol({ p }) {
  const Icon = icons[p.icon] || Folder
  return (
    <span className="projectIcon" style={{ background: p.color || 'var(--brand)' }}>
      <Icon />
    </span>
  )
}
function Progress({ rows }) {
  const done = rows.filter((t) => t.status === 'Completed').length
  return (
    <div className="projectProgress">
      <small className="font-mono">
        {done} of {rows.length} tasks completed
      </small>
      <progress max={rows.length || 1} value={done} />
    </div>
  )
}
export function Projects() {
  const { base, projects, can } = useSpace(),
    { tasks } = useWork()
  const [url, navigate] = useSearchParams()
  const [view, set] = useState('Grid'),
    [q, search] = useState(''),
    [status, filter] = useState('')
  const visible = projects.filter(
    (p) =>
      (status ? p.status === status : p.status !== 'Archived') &&
      p.name.toLowerCase().includes(q.toLowerCase()),
  )
  return (
    <>
      <div className="toolbar">
        <input
          type="search"
          placeholder="Find a project"
          aria-label="Find a project"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Project status" value={status} onChange={(e) => filter(e.target.value)}>
          <option value="">All current</option>
          {[...states, 'Archived'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select aria-label="Project view" value={view} onChange={(e) => set(e.target.value)}>
          <option>Grid</option>
          <option>List</option>
        </select>
        {can('projects.manage') && (
          <button className="btn primary" onClick={() => navigate({ new: '1' })}>
            <Plus />
            New project
          </button>
        )}
      </div>
      {!visible.length && <p className="panel">No matching projects.</p>}
      <div className={'projectCatalog ' + view}>
        {visible.map((p) => (
          <Link className="panel" key={p._id} to={'/app' + base + '/projects/' + p._id}>
            <div className="spread">
              <Symbol p={p} />
              <span className="role">{p.status}</span>
            </div>
            <div>
              <h2>{p.name}</h2>
              <small>
                {p.visibility} · {p.priority} priority
              </small>
            </div>
            <Progress rows={tasks.filter((t) => t.projectId === p._id)} />
            <small>
              {p.dueDate ? 'Due ' + p.dueDate : 'No deadline'} · {p.memberIds.length} on team
            </small>
          </Link>
        ))}
      </div>
      {url.has('new') && can('projects.manage') && (
        <Modal
          title="New project"
          description="Choose a template and team."
          close={() => navigate({})}
        >
          <ProjectForm done={() => navigate({})} />
        </Modal>
      )}
    </>
  )
}
function Details({ p, save }) {
  const { people } = useSpace()
  return (
    <section className="panel">
      <h2>Edit project</h2>
      <Action
        label="Save project"
        perform={(data) =>
          save({
            ...data,
            startDate: data.startDate || null,
            dueDate: data.dueDate || null,
            estimatedHours: number(data.estimatedHours),
          })
        }
      >
        <label>
          Project name
          <input required name="name" maxLength={160} defaultValue={p.name} />
        </label>
        <label>
          Description
          <textarea name="description" defaultValue={p.description} maxLength={5000} />
        </label>
        <div className="pair">
          <label>
            Status
            <select name="status" defaultValue={p.status}>
              {states.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select name="priority" defaultValue={p.priority}>
              {priorities.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="pair">
          <label>
            Start date
            <input type="date" name="startDate" defaultValue={p.startDate || ''} />
          </label>
          <label>
            Due date
            <input type="date" name="dueDate" defaultValue={p.dueDate || ''} />
          </label>
        </div>
        <div className="pair">
          <label>
            Project manager
            <select name="managerId" defaultValue={p.managerId}>
              {people
                .filter((m) => m.role !== 'Employee')
                .map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Estimated hours
            <input
              type="number"
              name="estimatedHours"
              min="0"
              step=".25"
              defaultValue={p.estimatedHours ?? ''}
            />
          </label>
        </div>
        <div className="pair">
          <label>
            Icon
            <select name="icon" defaultValue={p.icon}>
              {Object.keys(icons).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Color
            <input type="color" name="color" defaultValue={p.color || '#c2410c'} />
          </label>
        </div>
      </Action>
    </section>
  )
}
function Milestones({ p, manage, save }) {
  const [key, reset] = useState(0)
  async function change(milestones) {
    try {
      await save({ milestones })
    } catch (e) {
      toast.error(e.message)
    }
  }
  return (
    <section className="panel">
      <h2>Milestones</h2>
      {!p.milestones.length && <p className="muted">No milestones yet.</p>}
      {p.milestones.map((m, i) => (
        <div key={i} className="spaceChoice">
          <label className="checkMember grow">
            <input
              disabled={!manage}
              type="checkbox"
              checked={m.done}
              onChange={() =>
                change(p.milestones.map((v, j) => (j === i ? { ...m, done: !m.done } : v)))
              }
            />
            {m.name} · {m.date}
          </label>
          {manage && (
            <button
              className="danger"
              onClick={() =>
                confirm('Delete this milestone?') && change(p.milestones.filter((v, j) => i !== j))
              }
            >
              Delete
            </button>
          )}
        </div>
      ))}
      {manage && (
        <Action
          key={key}
          label="Add milestone"
          perform={async (data) => {
            await save({ milestones: [...p.milestones, { ...data, done: false }] })
            reset(key + 1)
          }}
        >
          <div className="pair">
            <label>
              Milestone name
              <input name="name" required maxLength={160} />
            </label>
            <label>
              Deadline
              <input name="date" type="date" required />
            </label>
          </div>
        </Action>
      )}
    </section>
  )
}
function Insights({ p, activity }) {
  const { base, space } = useSpace(),
    { person } = useWork()
  const query = useData(base + '/projects/' + p._id + (activity ? '/activity' : '/reports'))
  if (query.error || !query.data) return <Pending query={query} />
  const r = query.data
  return (
    <section className="panel">
      <h2>{activity ? 'Project activity' : 'Task completion · ' + r.completion + '%'}</h2>
      {activity ? (
        r.length ? (
          r.map((a) => (
            <article className="note" key={a._id}>
              <small>
                {new Date(a.createdAt).toLocaleString(undefined, { timeZone: space.timezone })} ·{' '}
                {person(a.userId)}
              </small>
              {a.summary}
            </article>
          ))
        ) : (
          'No activity yet.'
        )
      ) : (
        <>
          <p>
            {r.done} of {r.total} tasks completed. Progress counts tasks equally.
          </p>
          {r.counts.map((s) => (
            <div className="spaceChoice" key={s._id}>
              <div>
                <b>
                  {s._id} · {s.count}
                </b>
                <small>
                  {s.estimate} estimated hours · {s.actual} recorded hours · {s.unestimated} missing
                  estimates
                </small>
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  )
}
export function Project({ id }) {
  const { base, can, people } = useSpace(),
    { tasks, project, person } = useWork(),
    write = useWrite()
  const [url, go] = useSearchParams(),
    [edit, set] = useState(false)
  const p = project(id)
  if (!p)
    return (
      <p className="panel">
        Project unavailable.{' '}
        <Link to={'/app' + base + '/projects'} className="accent">
          All projects
        </Link>
      </p>
    )
  const archived = p.status === 'Archived',
    manage = can('projects.manage') && !archived
  const tabs = [
    'Overview',
    'Tasks',
    'Board',
    'Calendar',
    'Team',
    'Milestones',
    'Activity',
    ...(can('analytics.read') ? ['Reports'] : []),
    ...(manage ? ['Settings'] : []),
  ]
  const tab = tabs.includes(url.get('tab')) ? url.get('tab') : 'Overview'
  const rows = tasks.filter((t) => t.projectId === id)
  async function save(data) {
    await write(base + '/projects/' + id, data, 'PATCH')
    toast.success('Project updated')
  }
  async function toggle() {
    if (
      !confirm(
        archived
          ? 'Restore this project?'
          : 'Archive this project? Its tasks will become read-only.',
      )
    )
      return
    try {
      await save({ status: archived ? 'Active' : 'Archived' })
      go({})
    } catch (e) {
      toast.error(e.message)
    }
  }
  return (
    <>
      <div className="spread">
        <div className="row">
          <Symbol p={p} />
          <div>
            <h2>{p.name}</h2>
            <small>
              {p.status} · {p.visibility} · {person(p.managerId)}
            </small>
          </div>
        </div>
        {can('projects.manage') && (
          <button className="btn" onClick={toggle}>
            {archived ? <RotateCcw /> : <Archive />}
            {archived ? 'Restore project' : 'Archive project'}
          </button>
        )}
      </div>
      <nav className="projectTabs">
        {tabs.map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => go({ tab: t })}>
            {t}
          </button>
        ))}
      </nav>
      {tab === 'Overview' && (
        <>
          <section className="panel mb-5">
            <div className="spread">
              <h2>Progress</h2>
              <Priority value={p.priority} />
            </div>
            <p>{p.description}</p>
            <small>
              {p.startDate || 'No start date'} → {p.dueDate || 'No deadline'} ·{' '}
              {p.estimatedHours ?? '—'} estimated hours
            </small>
            <Progress rows={rows} />
          </section>
          <div className="spread mb-3">
            <h3>Recent tasks</h3>
            <button className="accent" onClick={() => go({ tab: 'Tasks' })}>
              All tasks
            </button>
          </div>
          <TaskList rows={rows.slice(-5).reverse()} />
        </>
      )}
      {(tab === 'Tasks' || tab === 'Board') && (
        <Tasks key={tab} board={tab === 'Board'} parent={p} />
      )}
      {tab === 'Calendar' && <Calendar parent={p} />}
      {tab === 'Team' && (
        <section className="panel">
          <div className="spread">
            <h2>Project team</h2>
            {manage && (
              <button className="btn" onClick={() => set(true)}>
                Manage access
              </button>
            )}
          </div>
          {people
            .filter((m) => p.memberIds.includes(m.userId))
            .map((m) => (
              <div key={m._id} className="spaceChoice">
                <Avatar id={m.userId} />
                {m.name} · {m.role}
              </div>
            ))}
        </section>
      )}
      {edit && (
        <Modal
          title="Project access"
          description="Choose who can see the project and its tasks."
          close={() => set(false)}
        >
          <ProjectForm project={p} done={() => set(false)} />
        </Modal>
      )}
      {tab === 'Milestones' && <Milestones p={p} save={save} manage={manage} />}
      {['Activity', 'Reports'].includes(tab) && <Insights p={p} activity={tab === 'Activity'} />}
      {tab === 'Settings' && <Details p={p} save={save} />}
    </>
  )
}
