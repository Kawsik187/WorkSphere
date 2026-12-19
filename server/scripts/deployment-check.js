import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { get } from 'node:https'
import { io } from 'socket.io-client'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

const key = () => randomBytes(32).toString('hex')
const dir = mkdtempSync(join(tmpdir(), 'ws-check-'))
const envFile = join(dir, 'check.env')
const project = 'ws-check-' + key().slice(0, 10)
const origin = 'https://localhost:8443'
writeFileSync(
  envFile,
  [
    'CLIENT_URL=' + origin,
    'MONGODB_URI=mongodb://mongo:27017/check?replicaSet=rs0',
    'REDIS_URL=redis://redis:6379',
    'SMTP_HOST=unused.invalid',
    'JWT_ACCESS_SECRET=' + key(),
    'JWT_REFRESH_SECRET=' + key(),
  ].join('\n'),
  { mode: 0o600 },
)

function compose(args, capture = false) {
  return execFileSync(
    'docker',
    [
      'compose',
      '-p',
      project,
      '-f',
      'compose.yaml',
      '-f',
      'compose.check.yaml',
      '--env-file',
      envFile,
      ...args,
    ],
    {
      env: {
        ...process.env,
        CLIENT_URL: origin,
        API_ENV_FILE: envFile,
        RELEASE: 'check',
        HTTP_BIND: '127.0.0.1:8080',
        HTTPS_BIND: '127.0.0.1:8443:8443',
      },
      stdio: capture ? 'pipe' : 'inherit',
    },
  )
}

let ca
function read(path, status = 200, token) {
  return new Promise((resolve, reject) => {
    get(
      origin + path,
      {
        ca,
        family: 4,
        signal: AbortSignal.timeout(5000),
        headers: {
          'Accept-Encoding': path.startsWith('/assets/') ? 'gzip' : 'identity',
          ...(token && { Authorization: 'Bearer ' + token }),
        },
      },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('error', reject)
        res.on('end', () =>
          res.statusCode === status
            ? resolve({ headers: res.headers, body: Buffer.concat(chunks).toString() })
            : reject(Error(path + ' returned ' + res.statusCode)),
        )
      },
    ).on('error', reject)
  })
}

try {
  compose(['up', '--build', '-d', '--wait', '--wait-timeout', '150'])
  for (let attempt = 0; ; attempt++) {
    try {
      ca = compose(['exec', '-T', 'web', 'cat', '/data/caddy/pki/authorities/local/root.crt'], true)
      await read('/api/v1/health')
      break
    } catch (err) {
      if (attempt >= 15) throw err
      await sleep(1000)
    }
  }
  const html = await read('/app/example/dashboard')
  assert.ok(html.headers['content-security-policy'])
  assert.equal(html.headers['cache-control'], 'no-cache')
  const asset = await read(html.body.match(/src="(\/assets\/[^"]+\.js)"/)[1])
  assert.match(asset.headers['cache-control'], /immutable/)
  assert.equal(asset.headers['content-encoding'], 'gzip')
  await read('/assets/missing.js', 404)
  await read('/api/unknown', 404)
  await read('/api/v1/auth/me', 401)
  const ready = await read('/api/v1/ready')
  assert.equal(JSON.parse(ready.body).data.status, 'ready')
  assert.equal(ready.headers['cache-control'], 'no-store')
  compose(['exec', '-T', 'api', 'sh', '-ec', 'test "$(id -u)" != 0 && test -w /data/uploads'])
  // The fixture runs only inside this temporary Compose project, outside the HTTP API.
  const token = compose(
    [
      'exec',
      '-T',
      'api',
      'node',
      '--input-type=module',
      '-e',
      `
    import mongoose from 'mongoose'
    import bcrypt from 'bcrypt'
    import { randomUUID } from 'node:crypto'
    import { connect, User, models } from './server/src/models/index.js'
    import { login } from './server/src/services/auth.js'
    import { create } from './server/src/services/tenants.js'
    if (process.env.MONGODB_URI !== 'mongodb://mongo:27017/check?replicaSet=rs0') throw Error()
    await connect()
    const password = randomUUID(), email = 'load@example.org'
    const user = await User.create({ name: 'Load check', email,
      passwordHash: await bcrypt.hash(password, 4), isEmailVerified: true })
    const { _id: tenantId } = await create(user, { name: 'Load check', slug: 'load-check' })
    const project = await models.projects.create({ tenantId, name: 'Release', key: 'REL',
      visibility: 'Workspace', status: 'Active' })
    await models.tasks.insertMany(Array.from({ length: 500 }, (_, i) => ({
      tenantId, projectId: project.id, title: 'Task ' + i, taskNumber: i + 1,
      status: 'To Do', priority: 'Medium', assigneeId: user.id, reporterId: user.id,
    })))
    process.stdout.write((await login({ email, password }, 'Deployment check')).accessToken)
    await mongoose.disconnect()
  `,
    ],
    true,
  ).toString()
  const socket = io(origin, {
    ca,
    family: 4,
    transports: ['websocket'],
    reconnection: false,
    timeout: 5000,
    extraHeaders: { Origin: origin },
    auth: { workspace: 'load-check', token },
  })
  try {
    await new Promise((resolve, reject) =>
      socket.once('connect', resolve).once('connect_error', reject),
    )
  } finally {
    socket.close()
  }
  const times = []
  const start = performance.now()
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      for (let i = 0; i < 20; i++) {
        const t = performance.now()
        const response =
          i % 2
            ? await read('/api/v1/ready')
            : await read('/api/v1/tenants/load-check/dashboard?days=7', 200, token)
        const { success, data } = JSON.parse(response.body)
        assert.equal(success, true)
        if (i % 2 === 0) assert.equal(data.totals.total, 500)
        times.push(performance.now() - t)
      }
    }),
  )
  times.sort((a, b) => a - b)
  console.log({
    requests: times.length,
    concurrency: 10,
    rps: Math.round((times.length * 1000) / (performance.now() - start)),
    p95ms: Math.ceil(times[189]),
    p99ms: Math.ceil(times[197]),
  })
  assert.ok(times[189] < 1000, 'Local p95 exceeded 1 second')
  compose(['stop', 'redis'])
  await read('/api/v1/ready', 503)
  await read('/api/v1/health')
  compose(['start', 'redis'])
  for (let attempt = 0; ; attempt++) {
    try {
      await read('/api/v1/ready')
      break
    } catch (err) {
      if (attempt >= 30) throw err
      await sleep(1000)
    }
  }
  console.log('Deployment and recovery checks passed')
} catch (err) {
  compose(['logs', '--tail', '20', 'api', 'web'])
  throw err
} finally {
  try {
    compose(['down', '--volumes'])
  } finally {
    unlinkSync(envFile)
    rmdirSync(dir)
  }
}
