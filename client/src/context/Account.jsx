import { createContext, useContext, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, refresh, setAccess } from '../services/api'
const Auth = createContext(null),
  Theme = createContext(null)
export const useAuth = () => useContext(Auth)
export const useTheme = () => useContext(Theme)
export function Provider({ children }) {
  const client = useQueryClient()
  const {
    data: user,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: ['identity'],
    queryFn: async () => {
      try {
        return await refresh()
      } catch (e) {
        if (e.status !== 401) throw e
        return null
      }
    },
    staleTime: Infinity,
    retry: false,
  })
  const [mode, setMode] = useState(() => localStorage.getItem('appearance') || 'system')
  function update(value) {
    client.setQueryData(['identity'], value)
  }
  function clear() {
    client.cancelQueries({ queryKey: ['identity'] })
    setAccess(null)
    update(null)
    client.removeQueries({ queryKey: ['platform'] })
    client.removeQueries({ queryKey: ['sessions'] })
    client.removeQueries({ queryKey: ['workspace'] })
  }
  async function signOut() {
    await api('logout', {})
    clear()
    localStorage.setItem('logout', Date.now())
  }
  function signIn(data) {
    client.cancelQueries({ queryKey: ['identity'] })
    setAccess(data.accessToken, data.user._id)
    update(data.user)
  }
  useEffect(() => {
    const sync = (e) => {
      if (e.key === 'logout') clear()
    }
    window.addEventListener('signed-out', clear)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('signed-out', clear)
      window.removeEventListener('storage', sync)
    }
  }, [])
  useEffect(() => {
    if (user?.preferences?.theme) setMode(user.preferences.theme)
  }, [user?.preferences?.theme])
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      document.documentElement.classList.toggle(
        'dark',
        mode === 'dark' || (mode === 'system' && media.matches),
      )
    }
    apply()
    localStorage.setItem('appearance', mode)
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [mode])
  return (
    <Auth.Provider value={{ user, update, signIn, signOut, clear, isPending, error, refetch }}>
      <Theme.Provider value={{ mode, setMode }}>{children}</Theme.Provider>
    </Auth.Provider>
  )
}
