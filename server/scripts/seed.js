import { mkdir, readFile, writeFile } from 'node:fs/promises'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { demo, env, random } from '../src/config/index.js'
import { connect, User } from '../src/models/index.js'
if (!demo || env.MONGODB_URI !== 'mongodb://127.0.0.1:27081/worksphere?replicaSet=rs0')
  throw Error('Seeding requires ENABLE_DEMO_MODE=true and the default local database.')
const path = '.local/demo.json'
const email = 'hari@worksphere.test'
await mkdir('.local', { recursive: true })
try {
  await writeFile(path, JSON.stringify({ email, password: random().slice(0, 24) }, null, 2), {
    flag: 'wx',
    mode: 0o600,
  })
} catch (e) {
  if (e.code !== 'EEXIST') throw e
}
const { password } = JSON.parse(await readFile(path, 'utf8'))
await connect()
try {
  const passwordHash = await bcrypt.hash(password, 12)
  const user = await User.findOneAndUpdate(
    { email },
    {
      $setOnInsert: {
        email,
        name: 'Hari',
        passwordHash,
        isEmailVerified: true,
        globalRole: 'User',
      },
    },
    { upsert: true, new: true },
  )
  if (!(await bcrypt.compare(password, user.passwordHash)))
    throw Error('Existing account preserved. Its password differs from the local credentials.')
  console.log('Phase 1 demo account ready. Read .local/demo.json for credentials.')
} finally {
  await mongoose.disconnect()
}
