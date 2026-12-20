import { attachLive, watchChanges } from './sockets/live.js'
import { startProcessing } from './services/queue.js'
import mongoose from 'mongoose'
import { app } from './app.js'
import { env, log, prod } from './config/index.js'
import { connect } from './models/index.js'
let stage = 'connect-and-initialize-models'
try {
  await connect()
  stage = 'verify-replica-set'
  const hello = await mongoose.connection.db.admin().command({ hello: 1 })
  if (!hello.setName && hello.msg !== 'isdbgrid') throw Error('Replica set required')
  stage = 'initialize-background-jobs'
  app.locals.jobs = await startProcessing()
  stage = 'start-http-and-websocket'
  const server = app.listen(env.PORT, prod ? '0.0.0.0' : '127.0.0.1', () =>
    log.info({ port: env.PORT }, 'API ready'),
  )
  app.locals.live = attachLive(server, app.locals.jobs.redis)
  const stopWatching = watchChanges(app.locals.live)
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.once(signal, async () => {
      if (app.locals.draining) return
      app.locals.draining = true
      setTimeout(() => process.exit(1), 30000).unref()
      await app.locals.live.close()
      server.closeIdleConnections?.()
      await new Promise((resolve) => server.close(resolve))
      await stopWatching()
      await app.locals.jobs.stop()
      await mongoose.disconnect()
      process.exit(0)
    })
} catch (error) {
  const message = String(error.message || '')
  const category = /bad auth|authentication failed|auth failed/i.test(message)
    ? 'authentication'
    : /not authorized|unauthorized|permission|not allowed/i.test(message)
      ? 'authorization'
      : /index|duplicate key/i.test(message)
        ? 'index-initialization'
        : /unsupported|not supported|not permitted/i.test(message)
          ? 'unsupported-operation'
          : /timeout|timed out|connection refused/i.test(message)
            ? 'connectivity'
            : 'unknown'
  const code = typeof error.code === 'number' ? error.code : undefined
  const codeName = /^[A-Za-z][A-Za-z0-9_]{0,70}$/.test(error.codeName || '') ? error.codeName : undefined
  log.error({ stage, type: error.name, code, codeName, category }, 'Startup failed')
  process.exit(1)
}
