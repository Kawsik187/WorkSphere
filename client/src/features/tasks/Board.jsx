import { useState } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
} from '@dnd-kit/core'
import {
  GripVertical,
  CalendarDays,
  MessageSquare,
  ListTree,
  Plus,
  Search,
  CircleDashed,
  Circle,
  Clock,
  Eye,
  CheckCircle2,
} from 'lucide-react'
import { useSpace } from '../workspaces/context'
import { useWork, Avatar, Priority, priorities, statuses, order } from './work'
const icons = [CircleDashed, Circle, Clock, Eye, CheckCircle2]
function Card({ item: t }) {
  const { childCounts, open, today } = useWork()
  return (
    <button className="taskBody" onClick={() => open(t._id)}>
      <span className="spread">
        <span className="taskId">#{t.taskNumber}</span>
        <Priority value={t.priority} />
      </span>
      <strong>{t.title}</strong>
      {t.tags.length > 0 && (
        <span className="labels">
          {t.tags.slice(0, 3).map((tag, i) => (
            <span key={i}>{tag}</span>
          ))}
        </span>
      )}
      {t.dueDate && (
        <span
          className={
            'row font-mono ' + (t.dueDate < today && t.status !== 'Completed' ? 'danger' : 'muted')
          }
        >
          <CalendarDays />
          {t.dueDate}
          {t.dueDate < today && t.status !== 'Completed' ? ' · Late' : ''}
        </span>
      )}
      <span className="cardBottom">
        <Avatar id={t.assigneeId} />
        <span className="grow" />
        <ListTree />
        {childCounts.get(t._id) || 0}
        <MessageSquare />
        {t.commentCount || 0}
      </span>
    </button>
  )
}
function Draggable({ item, disabled }) {
  const { tasks, move } = useWork()
  function reorder(e) {
    if (!e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const siblings = tasks
      .filter((t) => t.projectId === item.projectId && t.status === item.status)
      .sort(order)
    const index = siblings.findIndex((t) => t._id === item._id),
      up = e.key === 'ArrowUp'
    if ((up && index === 0) || (!up && index === siblings.length - 1)) return
    const next = siblings[up ? index - 1 : index + 2],
      previous = siblings[up ? index - 2 : index + 1]
    const position = next
      ? previous
        ? (previous.position + next.position) / 2
        : next.position - 1
      : previous.position + 1
    move(item, item.status, next?._id || null, position)
  }
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: item._id, disabled })
  const drop = useDroppable({ id: 'card:' + item._id, data: { item } })
  return (
    <div ref={drop.setNodeRef} className={drop.isOver ? 'target' : ''}>
      <div ref={setNodeRef} className={'taskCard' + (isDragging ? ' dragging' : '')}>
        {!disabled && (
          <button
            className="grip"
            {...attributes}
            {...listeners}
            onKeyDown={reorder}
            title="Drag or use Alt + ↑ / ↓ to reorder. Open the task to change status."
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            aria-label={'Drag ' + item.title}
            onClick={(e) => e.currentTarget.nextElementSibling.click()}
          >
            <GripVertical />
          </button>
        )}
        <Card item={item} />
      </div>
    </div>
  )
}
function Lane({ status, rows, parent }) {
  const { space, can } = useSpace(),
    { add } = useWork()
  const { setNodeRef, isOver } = useDroppable({ id: 'lane:' + status, data: { status } })
  const i = statuses.indexOf(status),
    Icon = icons[i]
  const manage = can('tasks.manage'),
    archived = parent.status === 'Archived'
  return (
    <section
      ref={setNodeRef}
      data-lane={status}
      className={'lane lane' + i + (isOver ? ' highlight' : '')}
    >
      <div className="laneHead">
        <Icon />
        <b>{status}</b>
        <span>{rows.length}</span>
        {manage && !archived && (
          <button aria-label={'Add task to ' + status} onClick={() => add(parent._id, status)}>
            <Plus />
          </button>
        )}
      </div>
      {rows.map((t) => (
        <Draggable
          key={t._id}
          item={t}
          disabled={archived || (!manage && t.assigneeId !== space.member.userId)}
        />
      ))}
      {!rows.length && <small className="emptyLane">No tasks</small>}
    </section>
  )
}
function Board({ rows, parent }) {
  const { move, moving } = useWork()
  const [active, set] = useState(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  function end({ over }) {
    set(null)
    if (!over || !active || moving) return
    const target = over.data.current.item
    if (target?._id === active._id) return
    const status = target?.status || over.data.current.status
    const column = rows.filter((t) => t.status === status && t._id !== active._id).sort(order)
    let index = target ? column.findIndex((t) => t._id === target._id) : column.length
    if (index < 0) return
    if (target && active.status === status && active.position < target.position) index++
    const next = column[index],
      previous = column[index - 1]
    const position = next
      ? previous
        ? (previous.position + next.position) / 2
        : next.position - 1
      : (previous?.position ?? -1) + 1
    move(active, status, next?._id || null, position)
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) => {
        const matches = pointerWithin(args)
        const nested = matches.find((m) => m.id.startsWith('card:'))
        return nested ? [nested] : matches
      }}
      onDragStart={({ active }) => set(rows.find((t) => t._id === active.id))}
      onDragCancel={() => set(null)}
      onDragEnd={end}
    >
      <div className="taskBoard" role="region" aria-label="Task board" tabIndex={0}>
        {statuses.map((s) => (
          <Lane
            key={s}
            parent={parent}
            status={s}
            rows={rows.filter((t) => t.status === s).sort(order)}
          />
        ))}
      </div>
      <DragOverlay>
        {active && (
          <div className="taskCard floating">
            <Card item={active} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
export function TaskList({ rows }) {
  const { person, open, project, today } = useWork()
  return (
    <section className="panel taskList">
      {rows.length ? (
        rows.map((t) => (
          <button key={t._id} onClick={() => open(t._id)}>
            <div>
              <b>
                #{t.taskNumber} <span>{t.title}</span>
              </b>
              <small>
                {project(t.projectId)?.name} · {person(t.assigneeId)}
              </small>
            </div>
            <Priority value={t.priority} />
            <span className="role">{t.status}</span>
            <small
              className={t.status !== 'Completed' && t.dueDate < today && t.dueDate ? 'danger' : ''}
            >
              {t.dueDate || 'No deadline'}
            </small>
            <Avatar id={t.assigneeId} />
          </button>
        ))
      ) : (
        <p className="muted">No tasks match this view.</p>
      )}
    </section>
  )
}
export function Tasks({ parent, board = false, mine = false }) {
  const { projects, people, space, can } = useSpace(),
    { tasks, add } = useWork()
  const [q, search] = useState(''),
    [priority, pick] = useState(''),
    [status, filter] = useState(''),
    [assignee, assign] = useState(''),
    [sort, sortBy] = useState('Newest')
  const active = projects.filter((p) => p.status !== 'Archived')
  const [selected, choose] = useState('')
  const current = parent || active.find((p) => p._id === selected) || (board ? active[0] : null)
  const ids = new Set(active.map((p) => p._id))
  const term = q.trim().toLowerCase()
  const rows = tasks
    .filter(
      (t) =>
        (current ? t.projectId === current._id : ids.has(t.projectId)) &&
        (!mine || t.assigneeId === space.member.userId) &&
        (!assignee || (t.assigneeId || 'none') === assignee) &&
        (!priority || priority === t.priority) &&
        (!status || status === t.status) &&
        (!term ||
          [t.title, '#' + t.taskNumber, t.description, ...t.tags]
            .join(' ')
            .toLowerCase()
            .includes(term)),
    )
    .sort((a, b) =>
      sort === 'Priority'
        ? priorities.indexOf(b.priority) - priorities.indexOf(a.priority)
        : sort === 'Due date'
          ? (a.dueDate || 'z').localeCompare(b.dueDate || 'z')
          : b.taskNumber - a.taskNumber,
    )
  return (
    <div className="delivery">
      <div className="toolbar">
        {!parent && (
          <select
            aria-label="Filter by project"
            value={current?._id || ''}
            onChange={(e) => choose(e.target.value)}
          >
            {!board && <option value="">All projects</option>}
            {active.map((p) => (
              <option value={p._id} key={p._id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <label className="searchField">
          <Search />
          <input
            aria-label="Search tasks"
            type="search"
            value={q}
            onChange={(e) => search(e.target.value)}
            placeholder="Find a task"
          />
        </label>
        <select
          aria-label="Priority filter"
          value={priority}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">All priorities</option>
          {priorities.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        {!mine && (
          <select
            aria-label="Assignee filter"
            value={assignee}
            onChange={(e) => assign(e.target.value)}
          >
            <option value="">All assignees</option>
            <option value="none">Unassigned</option>
            {people.map((p) => (
              <option key={p._id} value={p.userId}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        {!board && (
          <>
            <select
              aria-label="Status filter"
              value={status}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All statuses</option>
              {statuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select aria-label="Sort tasks" value={sort} onChange={(e) => sortBy(e.target.value)}>
              <option>Newest</option>
              <option>Priority</option>
              <option>Due date</option>
            </select>
          </>
        )}
        {can('tasks.manage') && active.length > 0 && current?.status !== 'Archived' && (
          <button className="btn primary" onClick={() => add(current?._id)}>
            <Plus />
            New task
          </button>
        )}
      </div>
      {board ? (
        current ? (
          <Board rows={rows} parent={current} />
        ) : (
          <p className="panel">Create or restore a project to use the board.</p>
        )
      ) : (
        <TaskList rows={rows} />
      )}
    </div>
  )
}
export const MyTasks = () => <Tasks mine />
export const Kanban = () => <Tasks board />
