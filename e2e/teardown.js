import mongoose from 'mongoose'
import { readdir, readFile, unlink, rmdir } from 'node:fs/promises'
export default async function cleanup() {
  const db = process.env.WS_TEST_DB
  if (!/^ws_browser_[a-f0-9-]{36}$/.test(db)) throw Error('Unexpected test DB')
  await mongoose.connect('mongodb://127.0.0.1:27081/' + db + '?replicaSet=rs0')
  try {
    const path = '.local/' + db
    for (const key of await readdir(path).catch(() => [])) {
      if (/^[a-f0-9]{64}$/.test(key)) await unlink(path + '/' + key)
    }
    await rmdir(path).catch((err) => {
      if (err.code !== 'ENOENT') throw err
    })
    await mongoose.connection.dropDatabase()
  } finally {
    await mongoose.disconnect()
  }
  for (const f of await readdir('.local/mail').catch(() => [])) {
    const path = '.local/mail/' + f
    const message = await readFile(path, 'utf8')
    if (
      [db, db + '-owner', db + '-employee'].some((prefix) =>
        message.startsWith(prefix + '@example.org\n'),
      )
    )
      await unlink(path)
  }
}
