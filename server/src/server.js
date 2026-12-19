import { attachLive, watchChanges } from './sockets/live.js'
import { startProcessing } from './services/queue.js'
import mongoose from 'mongoose'
import { app } from './app.js'
import { env, log, prod } from './config/index.js'
import { connect } from './models/index.js'
try {
  await connect()
  const hello = await mongoose.connection.db.admin().command({ hello: 1 })
  if (!hello.setName && hello.msg !== 'isdbgrid') throw Error('Replica set required')
  app.locals.jobs = await startProcessing()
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
  log.error({ type: error.name }, 'Startup failed. Check MongoDB replica set and configuration.')
  process.exit(1)
}
