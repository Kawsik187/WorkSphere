import { test, expect } from '@playwright/test'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { connect, User, Tenant } from '../server/src/models/index.js'
import { create } from '../server/src/services/tenants.js'
import { repository } from '../server/src/repositories/index.js'
import { login as issueSession } from '../server/src/services/auth.js'
const sessions = {}
const password = 'Browser project fixture!'
const email = (name) => name + '@cedar.test'
test.beforeAll(async () => {
  const db = process.env.WS_TEST_DB
  if (!/^ws_browser_[a-f0-9-]{36}$/.test(db)) throw Error('Invalid test database')
  await connect('mongodb://127.0.0.1:27081/' + db + '?replicaSet=rs0')
  try {
    const passwordHash = await bcrypt.hash(password, 6)
    const users = await User.create(
      ['Priya', 'Raj', 'Alex'].map((name) => ({
        name,
        email: email(name),
        passwordHash,
        isEmailVerified: true,
        globalRole: name === 'Alex' ? 'SuperAdmin' : 'User',
      })),
    )
    const tenant = await create(users[0], { name: 'Cedar Studio', slug: 'cedar' })
    await repository(tenant._id).members.create({
      role: 'Employee',
      status: 'active',
      userId: users[1].id,
      department: 'Engineering',
      skills: ['React'],
    })
    await Tenant.updateOne({ _id: tenant._id }, { 'settings.step': 4 })
    for (const key of ['Design', 'Research', 'Product'])
      await repository(tenant._id).projects.create({
        name: key,
        key,
        status: 'Active',
        visibility: 'Workspace',
        memberIds: users.slice(0, 2).map((u) => u.id),
      })
    await User.updateOne({ _id: users[1].id }, { workspaceIds: [tenant._id] })
    for (const user of users)
      sessions[user.name] = (
        await issueSession({ email: user.email, password }, 'Browser fixture')
      ).refreshToken
  } finally {
    await mongoose.disconnect()
  }
})
const click = (page, name) =>
  page.getByRole('button', { name, exact: true }).click({ timeout: 6000 })
const nav = (page, name) => page.getByRole('link', { name, exact: true }).click({ timeout: 6000 })
async function login(page, name) {
  await page
    .context()
    .addCookies([
      {
        name: 'ws_refresh',
        domain: 'localhost',
        path: '/api/v1/auth',
        httpOnly: true,
        sameSite: 'Strict',
        value: sessions[name],
      },
    ])
}

test('quota, demo billing, live assignment, security and platform suspension', async ({
  page,
  browser,
}) => {
  test.setTimeout(100000)
  const staff = await browser.newPage(),
    admin = await browser.newPage()
  for (const p of [page, staff, admin]) {
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => console.error(e.message))
  }
  try {
    await login(page, 'Priya')
    await page.goto('/app/cedar/projects')
    await click(page, 'New project')
    await page.getByLabel('Project name').fill('Fourth')
    await click(page, 'Create project')
    await expect(page.getByText(/projects limit reached/i)).toBeVisible()
    await page.goto('/app/cedar/billing')
    await expect(page.getByText('3 / 3', { exact: true })).toBeVisible()
    await click(page, 'Upgrade to Pro')
    await click(page, 'Confirm demo change')
    await expect(page.getByText('3 / 50', { exact: true })).toBeVisible()
    await page.setViewportSize({ width: 375, height: 812 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.setViewportSize({ width: 1440, height: 900 })
    await login(staff, 'Raj')
    await staff.goto('/app/cedar/security')
    await expect(staff.getByText(/403 · Access denied/)).toBeVisible()
    await staff.goto('/app/cedar/tasks')
    await expect(staff.locator('.connection')).toHaveText('Live')
    await nav(page, 'Kanban Board')
    await click(page, 'Add task to To Do')
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Task title').fill('Check live delivery')
    await dialog.getByLabel('Assignee').selectOption({ label: 'Raj' })
    await click(dialog, 'Create task')
    await expect(staff.getByText('Check live delivery')).toBeVisible()
    await expect(staff.getByLabel('Notifications, 1 unread')).toBeVisible()
    await nav(page, 'Security Center')
    await click(page, 'billing.simulated')
    await expect(page.getByText('plan · Pro')).toBeVisible()
    await click(page, 'Close')
    const download = page.waitForEvent('download')
    await click(page, 'Export audit CSV')
    expect((await download).suggestedFilename()).toBe('workspace-audit.csv')
    await page.setViewportSize({ width: 375, height: 812 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await login(admin, 'Alex')
    await admin.goto('/admin/dashboard')
    await expect(admin.getByText('Stripe test MRR')).toBeVisible()
    await nav(admin, 'Organizations')
    await admin.getByLabel('Find organization').fill('cedar')
    await admin.setViewportSize({ width: 375, height: 812 })
    expect(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    )
    for (const action of ['suspension', 'reactivation']) {
      await admin.getByRole('row').filter({ hasText: 'Cedar Studio' }).getByText('Review').click()
      await admin.getByLabel('Administrative reason').fill('Verify organization access')
      await click(admin, 'Confirm ' + action)
      await expect(admin.getByRole('dialog')).toHaveCount(0)
      await expect(
        admin.getByRole('cell', {
          name: action === 'suspension' ? 'suspended' : 'active',
          exact: true,
        }),
      ).toBeVisible()
      if (action === 'suspension')
        await expect(staff.getByText('Workspace or project unavailable')).toBeVisible()
    }
    await staff.reload()
    await expect(staff.getByText('Check live delivery')).toBeVisible()
    await nav(admin, 'Subscriptions')
    await expect(admin.getByRole('columnheader', { name: 'Payment state' })).toBeVisible()
    await expect(admin.getByRole('row').filter({ hasText: 'Cedar Studio' })).toContainText('Pro')
    await nav(admin, 'Security events')
    await expect(admin.getByText('Verify organization access').first()).toBeVisible()
    await nav(admin, 'System health')
    await expect(admin.getByText('MongoDB')).toBeVisible()
  } finally {
    await staff.close()
    await admin.close()
  }
})
