import { createContext, useContext, useState, useEffect, useMemo } from 'react'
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
      if (event === 'subscription.updated') return invalidate()
      const targeted = {
        'notification.created': ['/notifications', '/mentions'],
        'notification.read': ['/notifications', '/mentions'],
        'risk.updated': ['/risks', '/dashboard', '/analytics'],
        'automation.executed': ['/tasks', '/automations', '/workload', '/dashboard'],
      }
      if (event === 'membership.updated' || event === 'project.updated') return invalidate()
      const keys = targeted[event] || [
        '/tasks',
        ...(event === 'task.deleted' ? ['/mentions', '/notifications'] : []),
        '/projects/',
        '/calendar',
        '/search',
        '/dashboard',
        '/analytics',
        '/workload',
        '/risks',
        '/automations',
      ]
      client.invalidateQueries({
        queryKey: ['workspace', userId],
        predicate: (q) => keys.some((key) => q.queryKey[2]?.startsWith('/' + slug + key)),
      })
    }
    socket.onAny(resync)
    socket.on('connect', () => {
      set(true)
      retried = false
      if (timer) {
        invalidate()
        toast.success('Live updates restored')
      }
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
  const names = useMemo(() => new Map(people.map((p) => [p.userId, p.name])), [people])
  const parents = useMemo(() => new Map(projects.map((p) => [p._id, p])), [projects])
  const childCounts = useMemo(() => {
    const counts = new Map()
    for (const t of query.data || []) {
      if (t.parentTaskId) counts.set(t.parentTaskId, (counts.get(t.parentTaskId) || 0) + 1)
    }
    return counts
  }, [query.data])
  if (query.error || !query.data) return <Pending query={query} />
  const tasks = moving ? query.data.map((t) => (t._id === moving._id ? moving : t)) : query.data
  const person = (id) => names.get(id) || 'Unassigned'
  const project = (id) => parents.get(id)
  const open = (id) => show({ id })
  const add = (projectId, status = 'To Do', parentTaskId = null, assigneeId) =>
    show({ projectId, status, parentTaskId, assigneeId })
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
        childCounts,
        mentionQuery: mentions,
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
