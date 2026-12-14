import { mkdir, readFile, writeFile } from 'node:fs/promises'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { demo, env, random } from '../src/config/index.js'
import { connect, User, Tenant, transaction } from '../src/models/index.js'
import { repository } from '../src/repositories/index.js'
import { create, resolve, mutate, audit } from '../src/services/tenants.js'
import { createProject } from '../src/services/projects.js'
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
  const pathTeam = '.local/team.json'
  try {
    await writeFile(
      pathTeam,
      JSON.stringify(
        ['Priya', 'Raj', 'Kumar'].map((name) => ({
          name,
          email: name.toLowerCase() + '@worksphere.test',
          password: random().slice(0, 24),
        })),
        null,
        2,
      ),
      { flag: 'wx', mode: 0o600 },
    )
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  const accounts = { Hari: user }
  for (const { name, email, password } of JSON.parse(await readFile(pathTeam, 'utf8'))) {
    const passwordHash = await bcrypt.hash(password, 12)
    const account = await User.findOneAndUpdate(
      { email },
      { $setOnInsert: { email, name, passwordHash, isEmailVerified: true, globalRole: 'User' } },
      { upsert: true, new: true },
    )
    if (!(await bcrypt.compare(password, account.passwordHash)))
      throw Error('Existing account preserved. Check local team credentials.')
    accounts[name] = account
  }
  for (const [name, slug, ownerName, managerName, employeeName, project] of [
    ['TechNova Solutions', 'technova', 'Hari', 'Priya', 'Raj', 'Platform launch'],
    ['CreativeLabs Studio', 'creativelabs', 'Priya', 'Hari', 'Kumar', 'Brand refresh'],
  ]) {
    const owner = accounts[ownerName]
    if (await Tenant.exists({ slug })) {
      console.log('Existing workspace preserved:', slug)
      continue
    }
    const created = await create(owner, { name, slug })
    const db = repository(created._id)
    await transaction(async () => {
      await Tenant.updateOne({ _id: created._id }, { 'settings.step': 3 })
      for (const [person, role] of [
        [managerName, 'Manager'],
        [employeeName, 'Employee'],
      ]) {
        const userId = accounts[person].id
        const membership = await db.members.create({
          userId,
          role,
          skills: role === 'Manager' ? ['Planning'] : ['Design', 'React'],
        })
        await User.updateOne({ _id: userId }, { $addToSet: { workspaceIds: created._id } })
        await audit({ user: owner, db }, 'member.seeded', 'membership', membership._id)
      }
    })
    await mutate(await resolve(owner, slug), 'projects.manage', (ctx) =>
      createProject(ctx, {
        name: project,
        template: slug === 'technova' ? 'Software development' : 'Marketing campaign',
        visibility: 'Workspace',
        memberIds: [accounts[managerName].id, accounts[employeeName].id],
      }),
    )
  }
  console.log(
    'Development accounts ready. Read .local/demo.json and .local/team.json for credentials.',
  )
} finally {
  await mongoose.disconnect()
}
