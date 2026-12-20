import { test, expect } from '@playwright/test'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { connect, User, Tenant } from '../server/src/models/index.js'
import { create } from '../server/src/services/tenants.js'
import { repository } from '../server/src/repositories/index.js'
const password = 'Browser project fixture!'
const email = (name) => name + '@insights.test'
test.beforeAll(async () => {
  const db = process.env.WS_TEST_DB
  if (!/^ws_browser_[a-f0-9-]{36}$/.test(db)) throw Error('Invalid test database')
  await connect('mongodb://127.0.0.1:27081/' + db + '?replicaSet=rs0')
  try {
    const passwordHash = await bcrypt.hash(password, 6)
    const users = await User.create(
      ['Priya', 'Raj'].map((name) => ({
        name,
        email: email(name),
        passwordHash,
        isEmailVerified: true,
      })),
    )
    const tenant = await create(users[0], { name: 'Orchard Design', slug: 'orchard' })
    await repository(tenant._id).members.create({
      role: 'Employee',
      status: 'active',
      userId: users[1].id,
      department: 'Engineering',
      skills: ['React'],
    })
    const dbRepo = repository(tenant._id)
    await dbRepo.billing.update({}, { plan: 'Pro' })
    await Tenant.updateOne({ _id: tenant._id }, { 'settings.step': 4, counter: 20 })
    const dates = (offset) => new Date(Date.now() + offset * 86400000)
    const day = (offset) =>
      new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(dates(offset))
    const states = ['To Do', 'In Progress', 'Completed', 'In Review', 'Backlog']
    for (const [i, name] of ['Mobile checkout', 'Brand refresh', 'Research hub'].entries()) {
      const project = await dbRepo.projects.create({
        name,
        key: 'ORC-' + i,
        status: i === 2 ? 'Completed' : 'Active',
        color: ['#6759eb', '#10a581', '#ef925a'][i],
        visibility: 'Workspace',
        memberIds: users.map((u) => u.id),
        dueDate: day(3),
        milestones: [{ name: 'Client review', date: day(0), done: false }],
      })
      for (let j = 0; j < 5; j++) {
        const status = i === 2 ? 'Completed' : states[j]
        const title =
          ['Review copy', 'Update icons', 'Publish assets', 'Check contrast', 'Test navigation'][
            j
          ] +
          ' · ' +
          name
        const t = await dbRepo.tasks.create({
          title,
          projectId: project._id,
          taskNumber: i * 5 + j + 1,
          status,
          priority: 'Medium',
          assigneeId: users[j % 2].id,
          createdAt: dates(-15 + j + i),
          completedAt: status === 'Completed' ? dates(-10 + j + i) : null,
          dueDate: day(j - 1),
          estimatedHours: j + 2,
          actualHours: j,
          position: j,
        })
        await dbRepo.activity.create({
          userId: users[j % 2].id,
          projectId: project._id,
          taskId: t._id,
          createdAt: t.createdAt,
          action: 'task.created',
          summary: 'Created ' + title,
        })
      }
    }
    await User.updateOne({ _id: users[1].id }, { workspaceIds: [tenant._id] })
  } finally {
    await mongoose.disconnect()
  }
})
const click = (page, name) =>
  page.getByRole('button', { name, exact: true }).click({ timeout: 6000 })
const nav = (page, name) => page.getByRole('link', { name, exact: true }).click({ timeout: 6000 })
async function login(page, name) {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(email(name))
  await page.getByLabel('Password', { exact: true }).fill(password)
  await click(page, 'Log in')
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
}

const fits = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
const card = (page, title) =>
  page.locator('section.panel').filter({ has: page.getByText(title, { exact: true }) })
test('dashboard, live completion, reports and calendar filters', async ({ page, browser }) => {
  test.setTimeout(65000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setViewportSize({ width: 1440, height: 960 })
  await login(page, 'Priya')
  const start = Date.now()
  await page.goto('/app/orchard/dashboard')
  await expect(card(page, 'Completed').locator('b')).toHaveText('7')
  await expect(page.locator('.taskRing .recharts-sector').first()).toBeVisible()
  console.log('Dashboard navigation to metrics and donut in ms', Date.now() - start)
  await expect(card(page, 'Overdue').locator('b')).toHaveText('2')
  await expect(page.getByText('Pro plan')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('overview.png') })
  await click(page, 'Older')
  await expect(page.getByText('Page 2')).toBeVisible()
  await click(page, 'Newer')
  const employee = await browser.newPage({ viewport: { width: 375, height: 812 } })
  await login(employee, 'Raj')
  await employee.goto('/app/orchard/dashboard')
  await expect(card(employee, 'Open tasks').locator('b')).toHaveText('4')
  await fits(employee)
  await employee.screenshot({ path: test.info().outputPath('employee-overview.png') })
  await card(employee, 'Assigned to me').getByText('Update icons · Mobile checkout').click()
  const panel = employee.getByRole('dialog')
  await panel.getByRole('combobox', { name: 'Status' }).selectOption('Completed')
  await click(panel, 'Save task')
  await expect(card(page, 'Completed').locator('b')).toHaveText('8', { timeout: 7000 })
  await employee.goto('/app/orchard/analytics')
  await expect(employee.getByText(/403/)).toBeVisible()
  await employee.close()
  await nav(page, 'Analytics')
  await expect(page.getByText('Estimated vs actual')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('analytics.png'), fullPage: true })
  await page.getByLabel('Date range').selectOption('7')
  await expect(card(page, 'Completed').locator('b')).toHaveText('6')
  await page.getByLabel('Date range').selectOption('90')
  await expect(card(page, 'Completed').locator('b')).toHaveText('8')
  await page.getByLabel('Report project').selectOption({ label: 'Mobile checkout' })
  await page.getByLabel('Team member').selectOption({ label: 'Raj' })
  await expect(card(page, 'Completed').locator('b')).toHaveText('1')
  const download = page.waitForEvent('download')
  await click(page, 'Export CSV')
  const csv = await (await download).createReadStream()
  let data = ''
  for await (const chunk of csv) data += chunk.toString()
  expect(data).toContain('"Mobile checkout","Active","2","1"')
  expect(data).not.toContain('Brand refresh')
  await page.getByLabel('Date range').selectOption('custom')
  await page.getByLabel('Start date').fill('2001-01-01')
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByLabel('End date').fill('2001-01-02')
  await expect(page.getByText(/No matching tasks. Expand/)).toBeVisible()
  await page.setViewportSize({ width: 375, height: 812 })
  await fits(page)
  await page.goto('/app/orchard/calendar')
  await page.getByLabel('Calendar view').selectOption('Agenda')
  await page.getByLabel('Calendar project').selectOption({ label: 'Mobile checkout' })
  await page.getByLabel('Event type').selectOption('Milestone')
  await expect(page.getByText('Milestone · Client review')).toHaveCount(1)
  await fits(page)
  await click(page, 'My deadlines')
  await page.getByLabel('Jump to date').fill('2001-02-10')
  await expect(page.getByText(/No matching deadlines/)).toBeVisible()
  await click(page, 'Today')
  const tomorrow = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(
    new Date(Date.now() + 86400000),
  )
  await page.getByLabel('Jump to date').fill(tomorrow)
  await page.getByText(/Task · Publish assets/).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(errors).toEqual([])
})
