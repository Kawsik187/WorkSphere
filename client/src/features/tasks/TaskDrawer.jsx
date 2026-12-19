import { Matches } from '../intelligence/Matches'
import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { X, Paperclip, Trash2, Plus, Download } from 'lucide-react'
import { Action, useData, useSpace, useWrite, Pending } from '../workspaces/context'
import { useWork, number, priorities, statuses, split } from './work'
import { api } from '../../services/api'

function Choice({ name, label, options, selected }) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={selected}>
        {options.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </label>
  )
}
function Fields({ task: t, parent, all, manage }) {
  const { people, space } = useSpace()
  const [assignee, assign] = useState(t.assigneeId || '')
  const siblings = all.filter((other) => other._id !== t._id && other.projectId === parent._id)
  return (
    <>
      {manage && (
        <>
          <label>
            Task title
            <input
              name="title"
              required
              maxLength={160}
              defaultValue={t.title}
              placeholder="What needs to be done?"
            />
          </label>
          <label>
            Description
            <textarea name="description" rows={3} maxLength={5000} defaultValue={t.description} />
          </label>
        </>
      )}
      <div className="pair">
        <Choice name="status" label="Status" selected={t.status} options={statuses} />
        {manage && (
          <Choice
            name="priority"
            label="Priority"
            selected={t.priority || 'Medium'}
            options={priorities}
          />
        )}
      </div>
      {manage && (
        <>
          <label>
            Assignee
            <select name="assigneeId" value={assignee} onChange={(e) => assign(e.target.value)}>
              <option value="">Unassigned</option>
              {people
                .filter((p) => parent.memberIds.includes(p.userId))
                .map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.name}
                  </option>
                ))}
            </select>
            <small>Add members from the project’s Team tab.</small>
          </label>
          <div className="pair">
            <label>
              Start date
              <input name="startDate" type="date" defaultValue={t.startDate || ''} />
            </label>
            <label>
              Due date
              <input name="dueDate" type="date" defaultValue={t.dueDate || ''} />
            </label>
          </div>
          <label>
            Estimate (hours)
            <input
              name="estimatedHours"
              type="number"
              step=".25"
              min="0"
              defaultValue={t.estimatedHours ?? ''}
            />
          </label>
        </>
      )}
      <div className="pair">
        <label>
          Actual hours
          <input
            name="actualHours"
            type="number"
            step=".25"
            min="0"
            defaultValue={t.actualHours ?? ''}
          />
        </label>
        <label>
          Remaining hours
          <input
            name="remainingHours"
            type="number"
            step=".25"
            min="0"
            defaultValue={t.remainingHours ?? ''}
          />
        </label>
      </div>
      {manage && (
        <>
          <label>
            Required skills
            <input
              name="requiredSkills"
              defaultValue={t.requiredSkills?.join(', ')}
              placeholder="React, CSS"
            />
          </label>
          {space.features.includes('Recommendations') && (
            <Matches key={parent._id} task={t} parent={parent} assign={assign} />
          )}
          <label>
            Labels
            <input name="tags" defaultValue={t.tags?.join(', ')} placeholder="Design, Frontend" />
          </label>
          <label>
            Parent task
            <select name="parentTaskId" defaultValue={t.parentTaskId || ''}>
              <option value="">None</option>
              {siblings.map((s) => (
                <option value={s._id} key={s._id}>
                  #{s.taskNumber} {s.title}
                </option>
              ))}
            </select>
          </label>
          {siblings.length > 0 && (
            <details className="dependencies">
              <summary>Dependencies ({t.dependencyIds?.length || 0})</summary>
              {siblings.map((s) => (
                <label className="checkMember" key={s._id}>
                  <input
                    type="checkbox"
                    name="dependencyIds"
                    value={s._id}
                    defaultChecked={t.dependencyIds?.includes(s._id)}
                  />
                  #{s.taskNumber} {s.title}
                </label>
              ))}
            </details>
          )}
        </>
      )}
    </>
  )
}
function Discussion({ item, parent, path, archived }) {
  const { people, space, can } = useSpace(),
    { person, refresh } = useWork(),
    write = useWrite()
  const comments = useData(path + '/comments'),
    files = useData(path + '/attachments')
  const [key, reset] = useState(0),
    [fileKey, resetFile] = useState(0)
  async function download(file) {
    try {
      const blob = await api('tenants' + path + '/attachments/' + file._id)
      const anchor = document.createElement('a')
      anchor.href = URL.createObjectURL(blob)
      anchor.download = file.originalName
      anchor.click()
      setTimeout(() => URL.revokeObjectURL(anchor.href), 10000)
    } catch (e) {
      toast.error(e.message)
    }
  }
  return (
    <>
      <h3>Comments</h3>
      {!archived && (
        <Action
          key={'message' + key}
          label="Post comment"
          perform={async (data, form) => {
            await write(path + '/comments', {
              content: data.content,
              mentions: form.getAll('mentions'),
            })
            reset((k) => k + 1)
            toast.success('Comment posted')
          }}
        >
          <label>
            Comment
            <textarea name="content" required maxLength={4000} placeholder="Share an update…" />
          </label>
          <details className="dependencies">
            <summary>Mention teammates</summary>
            {people
              .filter(
                (p) =>
                  p.userId !== space.member.userId &&
                  (parent.visibility === 'Workspace' || parent.memberIds.includes(p.userId)),
              )
              .map((p) => (
                <label key={p._id} className="checkMember">
                  <input type="checkbox" name="mentions" value={p.userId} />@{p.name}
                </label>
              ))}
          </details>
        </Action>
      )}
      {comments.error || !comments.data ? (
        <Pending query={comments} />
      ) : comments.data.length ? (
        comments.data.map((c) => (
          <article className="note" key={c._id}>
            <b>{person(c.authorId)}</b>
            <small>
              {new Date(c.createdAt).toLocaleString(undefined, { timeZone: space.timezone })}
            </small>
            <span className="accent">{c.mentions.map((id) => '@' + person(id)).join(' ')}</span>
            <p>{c.content}</p>
          </article>
        ))
      ) : (
        <small>No comments yet.</small>
      )}
      <h3>
        <Paperclip /> Attachments
      </h3>
      {!archived && (
        <Action
          key={'upload' + fileKey}
          label="Upload file"
          perform={async ({ file }) => {
            const body = new FormData()
            body.append('file', file)
            await api('tenants' + path + '/attachments', body, 'POST')
            await refresh()
            resetFile((k) => k + 1)
            toast.success('File uploaded')
          }}
        >
          <label>
            Choose file
            <input
              name="file"
              type="file"
              required
              accept=".png,.jpg,.jpeg,.pdf,.docx,.xlsx,.pptx"
            />
          </label>
        </Action>
      )}
      {files.error || !files.data ? (
        <Pending query={files} />
      ) : !files.data.length ? (
        <small>No attachments yet.</small>
      ) : (
        files.data.map((f) => (
          <div className="spread note" key={f._id}>
            <button className="row accent" onClick={() => download(f)}>
              <Download />
              {f.originalName}
            </button>
            {!archived && (f.uploadedBy === space.member.userId || can('tasks.manage')) && (
              <button
                className="danger"
                aria-label={'Remove ' + f.originalName}
                onClick={async () => {
                  if (confirm('Remove this attachment?'))
                    try {
                      await write(path + '/attachments/' + f._id, {}, 'DELETE')
                    } catch (e) {
                      toast.error(e.message)
                    }
                }}
              >
                <Trash2 />
              </button>
            )}
          </div>
        ))
      )}
      <TaskHistory item={item} />
    </>
  )
}
function TaskHistory({ item }) {
  const { base } = useSpace(),
    { person } = useWork()
  const query = useData(base + '/projects/' + item.projectId + '/activity')
  if (query.error || !query.data) return <Pending query={query} />
  const history = query.data.filter((a) => a.taskId === item._id)
  return (
    <>
      <h3>Recent activity</h3>
      {!history.length && <small>No recent activity for this task.</small>}
      {history.map((a) => (
        <small key={a._id}>
          {person(a.userId)} · {a.summary}
        </small>
      ))}
    </>
  )
}
export function TaskDrawer({ drawer, close }) {
  const { tasks, project, person, open, add, refresh } = useWork()
  const { can, space, base, projects } = useSpace(),
    write = useWrite()
  const current = tasks.find((t) => t._id === drawer.id)
  const [original, reload] = useState(current || drawer)
  const [projectId, select] = useState(
    original.projectId || projects.find((p) => p.status !== 'Archived')?._id,
  )
  const parent = project(projectId),
    manage = can('tasks.manage'),
    existing = !!drawer.id
  const available = parent && (!existing || current)
  const archived = parent?.status === 'Archived'
  const edit = available && !archived && (manage || current?.assigneeId === space.member.userId)
  const path = base + '/tasks' + (existing ? '/' + drawer.id : '')
  const stale = existing && current?.version !== original.version
  async function save(data, form) {
    if (stale) throw Error('Load the latest version before editing.')
    const payload = {
      ...data,
      actualHours: number(data.actualHours),
      remainingHours: number(data.remainingHours),
    }
    if (manage)
      Object.assign(payload, {
        assigneeId: data.assigneeId || null,
        requiredSkills: split(data.requiredSkills),
        tags: split(data.tags),
        parentTaskId: data.parentTaskId || null,
        dependencyIds: form.getAll('dependencyIds'),
        estimatedHours: number(data.estimatedHours),
        dueDate: data.dueDate || null,
        startDate: data.startDate || null,
      })
    try {
      await write(
        path,
        { ...payload, ...(existing ? { version: original.version } : { projectId }) },
        existing ? 'PATCH' : 'POST',
      )
      close()
      toast.success(existing ? 'Task saved' : 'Task created')
    } catch (e) {
      if (e.status === 409) await refresh()
      throw e
    }
  }
  const related = tasks.filter(
    (t) =>
      existing &&
      (t.parentTaskId === current?._id ||
        current?.dependencyIds?.includes(t._id) ||
        t._id === current?.parentTaskId),
  )
  return (
    <Dialog.Root open onOpenChange={(v) => !v && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content asChild>
          <motion.div
            className="taskDrawer"
            initial={{ x: 80, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ duration: 0.18 }}
          >
            <Dialog.Close className="closeDrawer" aria-label="Close task">
              <X />
            </Dialog.Close>
            <Dialog.Title className="text-xl font-semibold pr-10">
              {existing ? (
                <>
                  <span className="font-mono text-sm text-zinc-500 mr-2">
                    #{original.taskNumber}
                  </span>
                  {current?.title || 'Task unavailable'}
                </>
              ) : (
                'New task'
              )}
            </Dialog.Title>
            <Dialog.Description className="muted">
              {parent?.name || 'Choose an active project'}
              {archived ? ' · Archived' : ''}
            </Dialog.Description>
            {!existing && !drawer.projectId && (
              <label>
                Project
                <select value={projectId} onChange={(e) => select(e.target.value)}>
                  {projects
                    .filter((p) => p.status !== 'Archived')
                    .map((p) => (
                      <option value={p._id} key={p._id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {available ? (
              <>
                {!manage || archived ? (
                  <div className="note">
                    <b>
                      {current?.status} · {current?.priority} · {person(current?.assigneeId)}
                    </b>
                    <p>{current?.description}</p>
                    <small>
                      Due {current?.dueDate || 'unscheduled'} · Estimate{' '}
                      {current?.estimatedHours ?? '—'} h · Remaining{' '}
                      {current?.remainingHours ?? '—'} h
                    </small>
                    <small>
                      {[...(current?.tags || []), ...(current?.requiredSkills || [])].join(' · ')}
                    </small>
                  </div>
                ) : null}
                {stale && (
                  <div className="notice">
                    A newer version is available.{' '}
                    <button className="accent" onClick={() => reload(current)}>
                      Load latest version
                    </button>
                  </div>
                )}
                {edit && (
                  <Action
                    key={projectId + original.version}
                    label={existing ? 'Save task' : 'Create task'}
                    perform={save}
                  >
                    <Fields task={original} parent={parent} all={tasks} manage={manage} />
                  </Action>
                )}
                {existing && (
                  <>
                    {manage && !archived && (
                      <div className="spread mt-4">
                        <button className="btn" onClick={() => add(projectId, 'To Do', drawer.id)}>
                          <Plus />
                          Add subtask
                        </button>
                        <button
                          className="danger"
                          onClick={async () => {
                            if (confirm('Delete this task and its comments?'))
                              try {
                                await write(path, { version: original.version }, 'DELETE')
                                close()
                                toast.success('Task deleted')
                              } catch (e) {
                                toast.error(e.message)
                                await refresh()
                              }
                          }}
                        >
                          Delete task
                        </button>
                      </div>
                    )}
                    {related.map((t) => (
                      <button key={t._id} className="linkedTask" onClick={() => open(t._id)}>
                        {t.parentTaskId === current._id
                          ? 'Subtask'
                          : t._id === current.parentTaskId
                            ? 'Parent'
                            : 'Depends on'}{' '}
                        · #{t.taskNumber} {t.title} · {t.status}
                      </button>
                    ))}
                    <Discussion item={current} parent={parent} path={path} archived={archived} />
                  </>
                )}
              </>
            ) : (
              <p className="notice">This task or project is unavailable.</p>
            )}
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
