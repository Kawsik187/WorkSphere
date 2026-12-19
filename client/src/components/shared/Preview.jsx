import { useState } from 'react'
import {
  Layers,
  LayoutDashboard,
  SquareCheckBig,
  FolderKanban,
  Users,
  CalendarDays,
  Columns3,
  List,
  Plus,
  SlidersHorizontal,
  MessageSquare,
  Paperclip,
  CheckCircle2,
  Clock3,
  CircleDashed,
  CircleDot,
  ChevronsUpDown,
  ChartNoAxesCombined,
  ArrowUp,
  Equal,
  ArrowDown,
} from 'lucide-react'
import { Modal } from '../ui'

const columns = ['To Do', 'In Progress', 'In Review', 'Completed']
const people = ['Priya', 'Hari', 'Kumar', 'Raj']
const cards = [
  ['Design', 'Design homepage wireframes', 0, 0, 3, 2],
  ['Research', 'Collect user feedback', 0, 2, 2, 1],
  ['Development', 'Build navigation component', 1, 1, 4, 3],
  ['Design', 'Create mobile layouts', 1, 0, 1, 0],
  ['Content', 'Review landing page copy', 2, 3, 5, 1],
  ['Design', 'Audit color contrast', 2, 0, 2, 0],
  ['Research', 'Competitor analysis', 3, 2, 3, 2],
  ['Development', 'Set up repository', 3, 1, 2, 0],
].map(([tag, title, status, person, comments, files], id) => ({
  id,
  tag,
  title,
  status,
  person,
  comments,
  files,
}))
const tags = ['Design', 'Research', 'Development', 'Content']
const tabs = [
  ['Board', Columns3],
  ['List', List],
  ['Calendar', CalendarDays],
]

function Avatar({ id }) {
  return (
    <span title={people[id]} className={'face f' + id}>
      {people[id][0]}
      {['S', 'K', 'R', 'M'][id]}
    </span>
  )
}

export default function Preview() {
  const [tasks, setTasks] = useState(cards),
    [tab, setTab] = useState('Board'),
    [filter, setFilter] = useState('All'),
    [edit, setEdit] = useState(null),
    [menu, setMenu] = useState(false)
  const visible = tasks.filter((t) => filter === 'All' || people[t.person] === filter)

  function save(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    if (!data.title.trim()) return
    const task = { ...edit, ...data, status: +data.status, person: +data.person }
    setTasks(
      edit.id === tasks.length ? [...tasks, task] : tasks.map((t) => (t.id === edit.id ? task : t)),
    )
    setEdit(null)
    setFilter('All')
  }

  function add(status = 0) {
    setEdit({
      id: tasks.length,
      title: '',
      tag: 'Design',
      status,
      person: 0,
      comments: 0,
      files: 0,
    })
  }

  function card(task) {
    const Priority = [ArrowUp, Equal, ArrowDown][task.id % 3]
    return (
      <button type="button" key={task.id} className="ticket" onClick={() => setEdit(task)}>
        <span className="flex items-center justify-between gap-2">
          <span className={'tag t' + tags.indexOf(task.tag)}>{task.tag}</span>
          <Priority className={'priority p' + (task.id % 3)} />
        </span>
        <strong>{task.title}</strong>
        <span className="ticketMeta">
          <span className="font-mono text-[11px] muted">WS-{task.id + 101}</span>
          <span className="grow" />
          <MessageSquare />
          <span className="font-mono">{task.comments}</span>
          <Paperclip />
          <span className="font-mono">{task.files}</span>
          <Avatar id={task.person} />
        </span>
      </button>
    )
  }

  return (
    <section id="product" className="preview" aria-label="Interactive sample board">
      <aside>
        <div className="studio">
          <span>
            <Layers />
          </span>
          Design Studio
          <ChevronsUpDown />
        </div>
        {[
          ['Overview', LayoutDashboard],
          ['My Tasks', SquareCheckBig],
          ['Projects', FolderKanban],
          ['Calendar', CalendarDays],
          ['Team', Users],
          ['Analytics', ChartNoAxesCombined],
        ].map(([label, Icon]) => (
          <div className={label === 'Projects' ? 'selected' : ''} key={label}>
            <Icon />
            {label}
          </div>
        ))}
        <small>PROJECTS</small>
        <div>
          <i />
          Website Redesign
        </div>
        <div>
          <i className="mint" />
          Mobile App
        </div>
      </aside>
      <div className="previewMain">
        <div className="previewHead">
          <h2>Website Redesign</h2>
          <div className="faces">
            {people.map((name, id) => (
              <Avatar id={id} key={name} />
            ))}
          </div>
          <button type="button" className="btn primary" onClick={() => add()}>
            <Plus />
            Add task
          </button>
        </div>
        <div className="tabs">
          {tabs.map(([name, Icon]) => (
            <button
              type="button"
              key={name}
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
          <button
            type="button"
            aria-expanded={menu}
            className="filter"
            onClick={() => setMenu(!menu)}
          >
            <SlidersHorizontal />
            {filter === 'All' ? 'Filter' : filter}
          </button>
          {menu && (
            <div className="filterMenu panel">
              {['All', ...people].map((name) => (
                <button
                  type="button"
                  key={name}
                  onClick={() => {
                    setFilter(name)
                    setMenu(false)
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
        {!visible.length ? (
          <p className="p-8 muted">No matching tasks. Try another filter.</p>
        ) : tab === 'Board' ? (
          <div className="board">
            {columns.map((name, i) => {
              const Icon = [CircleDashed, Clock3, CircleDot, CheckCircle2][i],
                group = visible.filter((t) => t.status === i)
              return (
                <div className={'column col' + i} key={name}>
                  <div className="colTitle">
                    <Icon />
                    {name}
                    <span className="font-mono">{group.length}</span>
                    <button
                      type="button"
                      aria-label={'Add task to ' + name}
                      onClick={() => add(i)}
                    >
                      <Plus />
                    </button>
                  </div>
                  {group.map(card)}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="list">
            {visible.map((t) => (
              <button type="button" key={t.id} onClick={() => setEdit(t)}>
                {tab === 'Calendar' && <b className="font-mono">May {t.id + 1}</b>}
                <span className="font-mono text-[11px] muted">WS-{t.id + 101}</span>
                <span className="grow text-left">{t.title}</span>
                <span className="muted">{columns[t.status]}</span>
                <Avatar id={t.person} />
              </button>
            ))}
          </div>
        )}
      </div>
      {edit && (
        <Modal
          title={edit.title ? 'Edit sample task' : 'Add sample task'}
          description="Explore the demo. Changes last until you leave this page."
          close={() => setEdit(null)}
        >
          <form onSubmit={save}>
            <label>
              Task title
              <input
                name="title"
                defaultValue={edit.title}
                required
                pattern=".*\S.*"
                maxLength={60}
              />
            </label>
            <label>
              Status
              <select name="status" defaultValue={edit.status}>
                {columns.map((c, i) => (
                  <option key={c} value={i}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Assigned to
              <select name="person" defaultValue={edit.person}>
                {people.map((p, i) => (
                  <option key={p} value={i}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Label
              <select name="tag" defaultValue={edit.tag}>
                {tags.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn primary">
              Save task
            </button>
          </form>
        </Modal>
      )}
    </section>
  )
}
