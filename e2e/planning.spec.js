import { test, expect } from '@playwright/test'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { connect, User, Tenant } from '../server/src/models/index.js'
import { create } from '../server/src/services/tenants.js'
import { repository } from '../server/src/repositories/index.js'
const password = 'Workload browser fixture!'
test.beforeAll(async () => {
  const db = process.env.WS_TEST_DB
  if (!/^ws_browser_[a-f0-9-]{36}$/.test(db)) throw Error('Invalid test database')
  await connect('mongodb://127.0.0.1:27081/' + db + '?replicaSet=rs0')
  try {
    const passwordHash = await bcrypt.hash(password, 6)
    const [owner, worker] = await User.create(
      ['Neha', 'Kiran'].map((name) => ({
        name,
        email: name + '@planning.test',
        passwordHash,
        isEmailVerified: true,
      })),
    )
    const tenant = await create(owner, { name: 'Evergreen', slug: 'evergreen' })
    const repo = repository(tenant._id)
    await Tenant.updateOne({ _id: tenant._id }, { 'settings.step': 4 })
    await repo.billing.update({}, { plan: 'Pro' })
    await repo.members.create({
      role: 'Employee',
      userId: worker.id,
      department: 'Engineering',
      weeklyCapacityHours: 20,
      skills: ['React'],
      relevantExperience: 4,
    })
    await User.updateOne({ _id: worker.id }, { workspaceIds: [tenant._id] })
    await repo.projects.create({
      name: 'Studio',
      key: 'ST',
      status: 'Active',
      managerId: owner.id,
      visibility: 'Private',
      memberIds: [owner.id, worker.id],
      dueDate: '2020-01-01',
    })
  } finally {
    await mongoose.disconnect()
  }
})
const click = (p, name) => p.getByRole('button', { name, exact: true }).click({ timeout: 9000 })
async function login(p, name) {
  await p.goto('/login')
  await p.getByLabel('Email address').fill(name + '@planning.test')
  await p.getByLabel('Password', { exact: true }).fill(password)
  await click(p, 'Log in')
  await expect(p.getByRole('heading', { name: 'Profile' })).toBeVisible()
}
const fits = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
test('review a match, confirm assignment, run a rule and check scoped risk and inbox', async ({
  page,
  browser,
}) => {
  test.setTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await login(page, 'Neha')
  await page.goto('/app/evergreen/automations')
  await click(page, 'Label new tasks')
  await click(page, 'Save rule')
  await expect(page.getByRole('button', { name: 'Disable' })).toBeVisible()
  await page.getByRole('link', { name: 'Workload', exact: true }).click()
  await expect(page.getByText('60 h').first()).toBeVisible()
  await click(page, 'Quick create task')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Task title').fill('Draft components')
  await dialog.getByLabel('Required skills').fill('React')
  await dialog.getByLabel('Estimate (hours)').fill('24')
  await dialog.getByLabel('Priority').selectOption('Urgent')
  await click(dialog, 'Suggest assignees')
  await click(dialog, 'Assign Kiran')
  await expect(dialog.getByLabel('Assignee', { exact: false }).first()).not.toHaveValue('')
  await click(dialog, 'Create task')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(/Overloaded · 120%/)).toBeVisible()
  await page.mouse.move(1, 1)
  await expect(page.getByText('Task created', { exact: true })).toHaveCount(0, { timeout: 10000 })
  await page.screenshot({ path: test.info().outputPath('workload.png'), fullPage: true })
  await page.getByLabel('Workload period').selectOption('month')
  await page.getByLabel('departments').selectOption('Engineering')
  await expect(page.getByText('85.71 h').first()).toBeVisible()
  await page.getByText('Kiran', { exact: true }).click()
  await dialog.getByText(/Draft components/).click()
  await expect(dialog.getByLabel('Labels')).toHaveValue('Triage')
  await click(dialog, 'Close task')
  await page.getByRole('link', { name: 'Risk Center' }).click()
  await expect(page.getByText('Medium · 45/100')).toBeVisible()
  await page.setViewportSize({ width: 375, height: 812 })
  await expect
    .poll(async () => (await page.locator('.recharts-surface').first().boundingBox())?.width)
    .toBeLessThan(375)
  await fits(page)
  await page.goto('/app/evergreen/workload')
  await expect(page.getByText('Kiran', { exact: true })).toBeVisible()
  await fits(page)
  await page.goto('/app/evergreen/automations')
  await expect(page.getByText(/Succeeded/)).toBeVisible()
  await fits(page)
  const worker = await browser.newPage({ viewport: { width: 375, height: 812 } })
  await login(worker, 'Kiran')
  await worker.goto('/app/evergreen/notifications')
  await worker.getByLabel('Notification priority').selectOption('Important')
  await expect(worker.getByText(/Assigned to you/)).toBeVisible()
  await fits(worker)
  await worker.getByRole('button', { name: /Notifications, .* unread/ }).click()
  await worker
    .locator('.noticeMenu')
    .getByText(/Assigned to you/)
    .click()
  await expect(
    worker
      .getByRole('dialog')
      .getByText(/Draft components/)
      .first(),
  ).toBeVisible()
  await click(worker, 'Close task')
  await worker.getByRole('link', { name: 'Preferences', exact: true }).click()
  await worker.getByLabel('Daily email digest').check()
  await click(worker, 'Save preferences')
  await expect(worker.getByText('Preferences saved')).toBeVisible()
  await worker.reload()
  await expect(worker.getByLabel('Daily email digest')).toBeChecked()
  await worker.goto('/app/evergreen/risks')
  await expect(worker.getByText(/403/)).toBeVisible()
  await worker.close()
  expect(errors).toEqual([])
})
