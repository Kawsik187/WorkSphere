import { attachLive } from './sockets/live.js'
import mongoose from 'mongoose'
import { app } from './app.js'
import { env, log, prod } from './config/index.js'
import { connect } from './models/index.js'
try {
  await connect()
  const hello = await mongoose.connection.db.admin().command({ hello: 1 })
  if (!hello.setName && hello.msg !== 'isdbgrid') throw Error('Replica set required')
  const server = app.listen(env.PORT, prod ? '0.0.0.0' : '127.0.0.1', () =>
    log.info({ port: env.PORT }, 'API ready'),
  )
  app.locals.live = attachLive(server)
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.once(signal, () => server.close(() => mongoose.disconnect()))
} catch (error) {
  log.error({ type: error.name }, 'Startup failed. Check MongoDB replica set and configuration.')
  process.exit(1)
}
