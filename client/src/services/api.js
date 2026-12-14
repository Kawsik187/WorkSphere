let access, flight, owner
export const accessToken = () => access
export function setAccess(value, userId) {
  access = value
  owner = userId
}
async function send(path, body, method) {
  const response = await fetch('/api/v1/' + (path.startsWith('tenants') ? path : 'auth/' + path), {
    method: method || (body ? 'POST' : 'GET'),
    headers: {
      'X-WorkSphere': '1',
      ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(access ? { Authorization: 'Bearer ' + access } : {}),
    },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  })
  if (response.ok && response.headers.get('content-disposition')?.includes('attachment'))
    return response.blob()
  const result = await response
    .json()
    .catch(() => ({ message: 'Service unavailable. Please retry.' }))
  if (!response.ok)
    throw Object.assign(new Error(result.message), {
      status: response.status,
      fields: result.fieldErrors,
    })
  return result.data
}
export function refresh() {
  if (!flight) {
    const run = async () => {
      const data = await send('refresh', {})
      if (owner && owner !== data.user._id)
        throw Object.assign(new Error('Your account changed. Sign in again.'), { status: 401 })
      setAccess(data.accessToken, data.user._id)
      return data.user
    }
    flight = (navigator.locks ? navigator.locks.request('ws-refresh', run) : run()).finally(() => {
      flight = null
    })
  }
  return flight
}
export async function api(path, body, method) {
  const previous = access,
    identity = owner
  try {
    return await send(path, body, method)
  } catch (err) {
    if (err.status !== 401 || path === 'login') throw err
    try {
      if (previous === access) await refresh()
      if (!identity || identity !== owner) throw new Error('Session changed. Try again.')
      return await send(path, body, method)
    } catch (e) {
      if (e.status === 401) {
        setAccess(null)
        window.dispatchEvent(new Event('signed-out'))
      }
      throw e
    }
  }
}
