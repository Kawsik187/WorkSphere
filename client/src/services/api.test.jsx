// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest'
import { accessToken, api, refresh, setAccess } from './api'

const reply = (data) => Response.json({ success: true, data })
afterEach(() => {
  setAccess(null)
  vi.unstubAllGlobals()
})

it('rejects a success status with a missing API envelope', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('<html></html>'))
    .mockResolvedValueOnce(Response.json({ success: true }))
    .mockResolvedValueOnce(reply(null))
  vi.stubGlobal('fetch', fetch)
  await expect(api('me')).rejects.toMatchObject({ status: 502 })
  await expect(api('me')).rejects.toMatchObject({ status: 502 })
  await expect(api('logout', {})).resolves.toBeNull()
})
it('discards a delayed refresh after sign-out or account replacement', async () => {
  const { promise, resolve } = Promise.withResolvers()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => promise),
  )
  setAccess('first', 'user1')
  const pending = refresh()
  setAccess('second', 'user2')
  resolve(reply({ accessToken: 'old', user: { _id: 'user1' } }))
  await expect(pending).rejects.toThrow('Session changed')
  expect(accessToken()).toBe('second')
})
it('does not replay a workspace request under a different identity', async () => {
  const { promise, resolve } = Promise.withResolvers()
  const fetch = vi.fn(() => promise)
  vi.stubGlobal('fetch', fetch)
  setAccess('first', 'user1')
  const pending = api('tenants/example/tasks', { title: 'Review' })
  setAccess('second', 'user2')
  resolve(Response.json({ message: 'Expired' }, { status: 401 }))
  await expect(pending).rejects.toMatchObject({ status: 401 })
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(accessToken()).toBe('second')
})
