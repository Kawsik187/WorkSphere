import { it, expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../../src/app.js'
import { env } from '../../src/config/index.js'
import { spec } from '../../src/docs/openapi.js'

const protectedRoutes = Object.entries(spec.paths).flatMap(([path, methods]) =>
  Object.entries(methods)
    .filter(([, op]) => op.security?.some((s) => s.bearer))
    .map(([method]) => [method, path]),
)
it.each(protectedRoutes)('requires authentication for %s %s', async (method, template) => {
  const path = template.replace('{slug}', 'test-team').replace(/\{\w+\}/g, () => randomUUID())
  const api = request(app)
  const call = api[method]('/api/v1' + path)
    .set({ Origin: env.CLIENT_URL, 'X-WorkSphere': '1' })
  if (method !== 'get') call.send({})
  const res = await call.expect('Cache-Control', 'no-store').expect(401)
  expect(res.body).toMatchObject({ success: false, errorCode: 'INVALID_SESSION' })
})
