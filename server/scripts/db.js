import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
const dbPath = resolve('.local/mongo')
mkdirSync(dbPath, { recursive: true })
const systemBinary = process.env.MONGOD || 'C:/Program Files/MongoDB/Server/8.3/bin/mongod.exe'
const rs = await MongoMemoryReplSet.create({
  binary: existsSync(systemBinary) ? { systemBinary } : {},
  instanceOpts: [{ port: 27081, dbPath }],
  replSet: { count: 1, name: 'rs0', storageEngine: 'wiredTiger' },
})
console.log(rs.getUri())
for (const sig of ['SIGTERM', 'SIGINT'])
  process.on(sig, async () => {
    await rs.stop({ doCleanup: false })
    process.exit()
  })
