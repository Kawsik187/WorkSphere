let access, flight, owner
let generation = 0
const changed = () => new Error('Session changed. Try again.')
export const accessToken = () => access
export function setAccess(value, userId) {
  generation++
  flight = undefined
  access = value
  owner = userId
}
async function send(path, body, method) {
  const response = await fetch(
    '/api/v1/' + (path.startsWith('tenants') || path.startsWith('admin/') ? path : 'auth/' + path),
    {
      method: method || (body ? 'POST' : 'GET'),
      headers: {
        'X-WorkSphere': '1',
        ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(access ? { Authorization: 'Bearer ' + access } : {}),
      },
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    },
  )
  if (response.ok && response.headers.get('content-disposition')?.includes('attachment'))
    return response.blob()
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success !== true || !Object.hasOwn(result, 'data'))
    throw Object.assign(new Error(result?.message || 'Service unavailable. Please retry.'), {
      status: response.ok ? 502 : response.status,
      fields: result?.fieldErrors,
    })
  return result.data
}
export function refresh() {
  if (!flight) {
    const started = generation
    const run = async () => {
      if (generation !== started) throw changed()
      const data = await send('refresh', {})
      if (generation !== started) throw changed()
      if (owner && owner !== data.user._id)
        throw Object.assign(new Error('Your account changed. Sign in again.'), { status: 401 })
      access = data.accessToken
      owner = data.user._id
      return data.user
    }
    flight = (navigator.locks ? navigator.locks.request('ws-refresh', run) : run()).finally(() => {
      if (started === generation) flight = null
    })
  }
  return flight
}
export async function api(path, body, method) {
  const started = generation,
    previous = access,
    identity = owner
  try {
    const result = await send(path, body, method)
    if (started !== generation) throw changed()
    return result
  } catch (err) {
    if (started !== generation || err.status !== 401 || !identity) throw err
    try {
      if (previous === access) await refresh()
      if (started !== generation || identity !== owner) throw changed()
      const result = await send(path, body, method)
      if (started !== generation) throw changed()
      return result
    } catch (e) {
      if (started === generation && e.status === 401) {
        setAccess(null)
        window.dispatchEvent(new Event('signed-out'))
      }
      throw e
    }
  }
}
