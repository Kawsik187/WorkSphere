import { createContext, useContext, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../context/Account'
import { api } from '../../services/api'
import { Submit, ErrorMessage } from '../../components/ui'
export const Space = createContext(null)
export const useSpace = () => useContext(Space)
async function read(path) {
  const rows = await api('tenants' + path)
  if (!path.endsWith('/tasks')) return rows
  let page = rows
  while (page.length === 500) {
    page = await api('tenants' + path + '?after=' + page.at(-1).taskNumber)
    rows.push(...page)
  }
  return rows
}
export function useData(path, enabled = true) {
  const { user } = useAuth()
  return useQuery({
    queryKey: ['workspace', user?._id, path],
    queryFn: () => read(path),
    enabled: !!user?.isEmailVerified && enabled,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchInterval: 30000,
  })
}
export function useWrite() {
  const { user } = useAuth()
  const client = useQueryClient()
  return async (path, body = {}, method = 'POST') => {
    const result = await api('tenants' + path, body, method)
    const prefix = path.split('/')[1]
    const taskChange = /^\/[^/]+\/(tasks|mentions)(\/|$)/.test(path)
    await client.invalidateQueries({
      queryKey: ['workspace', user._id],
      predicate: (q) =>
        !taskChange ||
        ['/tasks', '/mentions', '/projects/', '/calendar', '/search'].some((s) =>
          q.queryKey[2]?.startsWith('/' + prefix + s),
        ),
    })
    return result
  }
}
export function Action({ children, label, perform, danger = false, className = '' }) {
  const [error, fail] = useState(),
    [busy, set] = useState(false)
  return (
    <form
      className={className}
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        const data = new FormData(e.currentTarget)
        set(true)
        fail(null)
        try {
          await perform(Object.fromEntries(data), data)
        } catch (e) {
          fail(e)
        } finally {
          set(false)
        }
      }}
    >
      {children}
      <ErrorMessage error={error} />
      <div className={danger ? 'destructive' : ''}>
        <Submit busy={busy}>{label}</Submit>
      </div>
    </form>
  )
}
export function Pending({ query }) {
  if (!query?.error)
    return (
      <p className="p-6 animate-pulse" role="status">
        Opening workspace…
      </p>
    )
  return (
    <div className="panel">
      <ErrorMessage error={query.error} />
      <button className="btn mt-4" onClick={() => query.refetch()}>
        Retry
      </button>
    </div>
  )
}
export const pathTo = (slug, section = 'dashboard') => '/app/' + slug + '/' + section
