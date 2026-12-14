import { createContext, useContext, useState, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { io } from 'socket.io-client'
import { toast } from 'sonner'
import { useSpace, useData, Pending } from '../workspaces/context'
import { accessToken, api, refresh } from '../../services/api'
import { TaskDrawer } from './TaskDrawer'
import { Command } from './Discovery'
import './delivery.css'

export const Work = createContext(null)
export const useWork = () => useContext(Work)
export const statuses = ['Backlog', 'To Do', 'In Progress', 'In Review', 'Completed']
export const priorities = ['Low', 'Medium', 'High', 'Urgent']
export const split = (s) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
export const number = (s) => (s === '' ? null : Number(s))
export const order = (a, b) => a.position - b.position || a.taskNumber - b.taskNumber
export const dayIn = (zone) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date())
export function WorkProvider({ children }) {
  const { space, people, projects, base } = useSpace(),
    client = useQueryClient()
  const query = useData(base + '/tasks'),
    mentions = useData(base + '/mentions')
  const [drawer, show] = useState(),
    [command, palette] = useState(),
    [online, set] = useState(false)
  const [moving, optimistic] = useState(null)
  const userId = space.member.userId,
    slug = space.slug
  const invalidate = () => client.invalidateQueries({ queryKey: ['workspace', userId] })
  useEffect(() => {
    const shortcut = (e) => {
      if (document.querySelector('[role="dialog"]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        palette('search')
      }
    }
    window.addEventListener('keydown', shortcut)
    const socket = io({
      transports: ['websocket'],
      auth: (cb) => cb({ token: accessToken(), workspace: slug }),
      reconnectionDelayMax: 5000,
    })
    let timer,
      closed = false,
      retried = false
    function resync(event) {
      if (event === 'membership.updated' || event === 'project.updated') return invalidate()
      for (const key of ['/tasks', '/mentions', '/projects/', '/calendar', '/search'])
        client.invalidateQueries({
          predicate: (q) =>
            q.queryKey[0] === 'workspace' &&
            q.queryKey[1] === userId &&
            q.queryKey[2]?.startsWith('/' + slug + key),
        })
    }
    socket.onAny(resync)
    socket.on('connect', () => {
      set(true)
      retried = false
      if (timer) invalidate()
    })
    async function reconnect() {
      if (closed || retried) return
      retried = true
      try {
        await api('tenants/' + slug)
        if (!closed) {
          await refresh()
          if (!closed) socket.connect()
        }
      } catch {
        if (!closed) invalidate()
      }
    }
    socket.on('connect_error', (err) => {
      set(false)
      if (err.message === 'Session unavailable') reconnect()
    })
    socket.on('disconnect', (reason) => {
      set(false)
      if (reason === 'io server disconnect') {
        invalidate()
        timer = setTimeout(reconnect, 1000)
      } else timer = true
    })
    return () => {
      closed = true
      if (timer !== true) clearTimeout(timer)
      socket.close()
      window.removeEventListener('keydown', shortcut)
    }
  }, [slug, userId, client])
  if (query.error || !query.data) return <Pending query={query} />
  const tasks = moving ? query.data.map((t) => (t._id === moving._id ? moving : t)) : query.data
  const person = (id) => people.find((p) => p.userId === id)?.name || 'Unassigned'
  const project = (id) => projects.find((p) => p._id === id)
  const open = (id) => show({ id })
  const add = (projectId, status = 'To Do', parentTaskId = null) =>
    show({ projectId, status, parentTaskId })
  async function move(item, status, beforeId, position) {
    if (moving) return
    optimistic({ ...item, status, position })
    try {
      await api(
        'tenants' + base + '/tasks/' + item._id + '/move',
        { version: item.version, status, beforeId },
        'PATCH',
      )
      await Promise.all([
        query.refetch(),
        client.invalidateQueries({
          queryKey: ['workspace', userId, base + '/projects/' + item.projectId + '/activity'],
        }),
      ])
    } catch (e) {
      toast.error(e.message)
      await query.refetch()
    } finally {
      optimistic(null)
    }
  }
  return (
    <Work.Provider
      value={{
        tasks,
        person,
        project,
        online,
        command,
        palette,
        move,
        moving,
        open,
        add,
        mentions: mentions.data || [],
        refresh: invalidate,
        today: dayIn(space.timezone),
      }}
    >
      {children}
      {drawer && <TaskDrawer key={drawer.id || 'new'} drawer={drawer} close={() => show(null)} />}
      {command && <Command close={() => palette(null)} />}
    </Work.Provider>
  )
}
export function Avatar({ id }) {
  const { person } = useWork()
  return (
    <span title={person(id)} className="taskAvatar">
      {id
        ? person(id)
            .split(' ')
            .slice(0, 2)
            .map((word) => word[0])
            .join('')
            .toUpperCase()
        : '–'}
    </span>
  )
}
export function Priority({ value }) {
  return <span className={'priorityLabel priority' + value}>{value}</span>
}
