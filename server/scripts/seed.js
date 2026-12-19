import { mkdir, readFile, writeFile } from 'node:fs/promises'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { demo, env, random } from '../src/config/index.js'
import { connect, User, Tenant, transaction } from '../src/models/index.js'
import { repository } from '../src/repositories/index.js'
import { create, resolve, mutate, audit } from '../src/services/tenants.js'
import { create as createTask, comment } from '../src/services/tasks.js'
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
    { upsert: true, returnDocument: 'after' },
  )
  if (!(await bcrypt.compare(password, user.passwordHash)))
    throw Error('Existing account preserved. Its password differs from the local credentials.')
  const adminPath = '.local/admin.json',
    adminEmail = 'platform-admin@worksphere.test'
  try {
    await writeFile(
      adminPath,
      JSON.stringify({ email: adminEmail, password: random().slice(0, 24) }, null, 2),
      { flag: 'wx', mode: 0o600 },
    )
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  const credentials = JSON.parse(await readFile(adminPath, 'utf8'))
  const admin = await User.findOneAndUpdate(
    { email: adminEmail },
    {
      $setOnInsert: {
        email: adminEmail,
        name: 'Local administrator',
        passwordHash: await bcrypt.hash(credentials.password, 12),
        isEmailVerified: true,
        globalRole: 'SuperAdmin',
      },
    },
    { upsert: true, returnDocument: 'after' },
  )
  if (
    admin.globalRole !== 'SuperAdmin' ||
    !(await bcrypt.compare(credentials.password, admin.passwordHash))
  )
    throw Error('Existing account preserved. Check local administrator credentials.')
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
      { upsert: true, returnDocument: 'after' },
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
      const ctx = await resolve(owner, slug)
      if (
        ctx?.member.role === 'Owner' &&
        (await ctx.db.audit.count({ action: 'member.seeded' })) >= 2
      )
        await examples(ctx, project, accounts[employeeName], accounts[managerName])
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
    await examples(
      await resolve(owner, slug),
      project,
      accounts[employeeName],
      accounts[managerName],
    )
  }
  console.log(
    'Development accounts ready. Local credentials are in .local/demo.json, team.json and admin.json.',
  )
} finally {
  await mongoose.disconnect()
}

async function examples(context, name, employee, manager) {
  const marker = { action: 'delivery.seeded' }
  if (await context.db.audit.one(marker)) return
  await mutate(context, 'tasks.manage', async (ctx) => {
    const project = await ctx.db.projects.one({
      name,
      createdBy: ctx.user._id,
      status: { $ne: 'Archived' },
      visibility: 'Workspace',
    })
    if (
      !project ||
      !project.memberIds.includes(employee.id) ||
      !project.memberIds.includes(manager.id) ||
      (await ctx.db.audit.one(marker))
    )
      return
    const date = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
    const software = name === 'Platform launch'
    const samples = [
      [
        'Backlog',
        software ? 'Map onboarding states' : 'Collect campaign examples',
        'Research',
        9,
        'Low',
        employee.id,
      ],
      [
        'To Do',
        software ? 'Update the help center' : 'Write launch copy',
        'Content',
        6,
        'Medium',
        ctx.user._id,
      ],
      [
        'In Progress',
        software ? 'Build responsive navigation' : 'Prepare social graphics',
        'Design',
        3,
        'High',
        employee.id,
      ],
      [
        'In Review',
        software ? 'Review mobile accessibility' : 'Approve brand palette',
        'Review',
        -1,
        'Urgent',
        manager.id,
      ],
      [
        'Completed',
        software ? 'Set up preview environment' : 'Confirm art direction',
        'Planning',
        -3,
        'Medium',
        employee.id,
      ],
    ]
    for (const [status, title, label, offset, priority, assigneeId] of samples) {
      const task = await createTask(ctx, {
        title,
        status,
        assigneeId,
        projectId: project._id,
        priority,
        tags: [label],
        requiredSkills: [label === 'Design' && software ? 'React' : label],
        estimatedHours: 6,
        remainingHours: status === 'Completed' ? 0 : 4,
        dueDate: date(offset),
      })
      if (status === 'In Progress')
        await comment(
          ctx,
          {
            content: 'Please share a progress update before the next review.',
            mentions: [employee.id],
          },
          task._id,
        )
    }
    await audit(ctx, marker.action, 'project', project._id)
  })
}
