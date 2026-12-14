export function reject(status, message, errorCode = 'REQUEST_DENIED') {
  throw Object.assign(new Error(message), { status, errorCode })
}
export function ok(res, data = null, message = 'OK', status = 200) {
  return res.status(status).json({ success: true, message, data })
}
