import { test, expect } from '@playwright/test'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { connect, User } from '../server/src/models/index.js'
import { create } from '../server/src/services/tenants.js'
import { repository } from '../server/src/repositories/index.js'
const password = 'Browser project fixture!'
const email = (name) => name + '@delivery.test'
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
    const tenant = await create(users[0], { name: 'Meridian Studio', slug: 'meridian' })
    await repository(tenant._id).members.create({
      role: 'Employee',
      status: 'active',
      userId: users[1].id,
      department: 'Engineering',
      skills: ['React'],
    })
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
const lane = (page, name) => page.locator('[data-lane="' + name + '"]')
async function drag(page, source, target) {
  const a = await source.boundingBox(),
    b = await target.boundingBox()
  await page.mouse.move(a.x + 10, a.y + 10)
  await page.mouse.down()
  await page.mouse.move(a.x + 25, a.y + 15, { steps: 4 })
  await page.mouse.move(b.x + b.width / 2, b.y + (b.height > 300 ? b.height - 40 : 54), {
    steps: 18,
  })
  await page.mouse.up()
}
const fits = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
test('project setup, board persistence, live employee collaboration and file access', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000)
  page.setDefaultTimeout(8000)
  page.on('pageerror', (err) => console.error(err.message))
  const failures = []
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes('/tenants/')) failures.push([r.status(), r.url()])
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page, 'Priya')
  await page.goto('/app/meridian/projects')
  await click(page, 'New project')
  await page.getByLabel('Project name').fill('Website launch')
  await page.getByLabel('Raj').check()
  await click(page, 'Create project')
  await page.getByRole('heading', { name: 'Website launch' }).click()
  await click(page, 'Settings')
  await page.getByLabel('Description').fill('Publish the new website')
  await page.getByLabel('Due date').fill('2026-12-23')
  await click(page, 'Save project')
  await expect(page.getByText('Project updated')).toBeVisible()
  await click(page, 'Milestones')
  await page.getByLabel('Milestone name').fill('Design review')
  await page.getByLabel('Deadline', { exact: true }).fill('2026-12-16')
  await click(page, 'Add milestone')
  await expect(page.getByText(/Design review ·/)).toBeVisible()
  await nav(page, 'Kanban Board')
  await expect(page.getByText('Live', { exact: true })).toBeVisible()
  const dialog = page.getByRole('dialog')
  for (const [title, status, priority, tag] of [
    ['Research audiences', 'Backlog', 'Low', 'Research'],
    ['Build navigation', 'To Do', 'High', 'Frontend'],
    ['Audit landing page', 'To Do', 'Medium', 'Design'],
    ['Draft release notes', 'In Review', 'Medium', 'Content'],
    ['Set up staging', 'Completed', 'High', 'DevOps'],
    ['Check mobile layout', 'In Progress', 'Urgent', 'QA'],
  ]) {
    await click(page, 'Add task to ' + status)
    await dialog.getByLabel('Task title').fill(title)
    await dialog.getByLabel('Assignee').selectOption({ label: 'Raj' })
    await dialog.getByLabel('Priority').selectOption(priority)
    await dialog.getByLabel('Due date').fill('2026-12-18')
    await dialog.getByLabel('Estimate (hours)').fill('4')
    await dialog.getByLabel('Labels').fill(tag)
    await click(dialog, 'Create task')
    await expect(dialog).toHaveCount(0)
    await expect(lane(page, status).getByText(title)).toBeVisible()
  }
  const employee = await browser.newPage({ viewport: { width: 390, height: 844 } })
  employee.setDefaultTimeout(6500)
  employee.on('pageerror', (e) => console.log(e.message))
  await login(employee, 'Raj')
  await employee.goto('/app/meridian/tasks')
  await expect(employee.getByText('Build navigation')).toBeVisible()
  await fits(employee)
  await expect(employee.locator('.connection')).toHaveText('Live')
  await drag(page, page.getByLabel('Drag Build navigation'), lane(page, 'In Progress'))
  await expect(lane(page, 'In Progress').getByText('Build navigation')).toBeVisible()
  await expect(
    employee.locator('.taskList button').filter({ hasText: 'Build navigation' }),
  ).toContainText('In Progress')
  await page.reload()
  await expect(lane(page, 'In Progress').getByText('Build navigation')).toBeVisible()
  await expect(lane(page, 'In Progress').locator('.taskCard').last()).toContainText(
    'Build navigation',
  )
  await drag(
    page,
    page.getByLabel('Drag Build navigation'),
    lane(page, 'In Progress').locator('.taskCard').first(),
  )
  await expect(lane(page, 'In Progress').locator('.taskCard').first()).toContainText(
    'Build navigation',
  )
  await page.waitForLoadState('networkidle')
  await page.reload()
  await expect(lane(page, 'In Progress').locator('.taskCard').first()).toContainText(
    'Build navigation',
  )
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: test.info().outputPath('board.png') })
  const persisted = page.waitForResponse((r) => r.url().endsWith('/move') && r.status() === 200)
  await page.getByLabel('Drag Build navigation').press('Alt+ArrowDown')
  await persisted
  await expect(lane(page, 'In Progress').locator('.taskCard').last()).toContainText(
    'Build navigation',
  )
  await page.waitForLoadState('networkidle')
  await page.getByText('Build navigation', { exact: true }).click()
  await dialog.getByRole('textbox', { name: 'Task title' }).fill('Unsaved draft')
  await employee.getByText('Build navigation').click()
  const panel = employee.getByRole('dialog')
  await employee.waitForTimeout(250)
  await employee.screenshot({ path: test.info().outputPath('task-mobile.png') })
  await panel.getByRole('combobox', { name: 'Status' }).selectOption('Completed')
  await click(panel, 'Save task')
  await expect(panel).toHaveCount(0)
  await expect(dialog.getByText(/A newer version is available/)).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: 'Task title' })).toHaveValue('Unsaved draft')
  await click(dialog, 'Load latest version')
  await expect(dialog.getByRole('textbox', { name: 'Task title' })).toHaveValue('Build navigation')
  await click(dialog, 'Close task')
  await expect(lane(page, 'Completed').getByText('Build navigation')).toBeVisible()
  await employee.getByText('Build navigation').click()
  await panel.getByRole('textbox', { name: 'Comment' }).fill('Ready to review')
  await panel.getByText('Mention teammates').click()
  await panel.getByLabel('@Priya').check()
  await click(panel, 'Post comment')
  await expect(panel.getByText('Ready to review')).toBeVisible()
  await panel.getByLabel('Choose file').setInputFiles({
    name: 'test.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lL8AAAAASUVORK5CYII=',
      'base64',
    ),
  })
  await click(panel, 'Upload file')
  await expect(panel.getByText('test.png')).toBeVisible()
  await click(page, 'Mentions, 1 unread')
  await dialog.getByText(/You were mentioned/).click()
  await expect(dialog.getByText('Ready to review')).toBeVisible()
  const download = page.waitForEvent('download')
  await click(dialog, 'test.png')
  expect((await download).suggestedFilename()).toBe('test.png')
  await click(dialog, 'Close task')
  await employee.close()
  await page.keyboard.press('Control+k')
  await dialog.getByRole('searchbox').fill('Build navigation')
  await dialog.getByText(/Task · #/).click()
  await expect(dialog.getByRole('textbox', { name: 'Task title' })).toHaveValue('Build navigation')
  await click(dialog, 'Close task')
  await page.setViewportSize({ width: 375, height: 812 })
  await fits(page)
  await page.screenshot({ path: test.info().outputPath('board-mobile.png') })
  await page.goto('/app/meridian/calendar')
  await expect(page.getByLabel('Calendar view')).toBeVisible()
  const week = page.waitForResponse((response) => {
    const url = new URL(response.url())
    const dates = url.searchParams
    return (
      url.pathname.endsWith('/calendar') &&
      Date.parse(dates.get('to')) - Date.parse(dates.get('from')) === 6 * 86400000
    )
  })
  await page.getByLabel('Calendar view').selectOption('Week')
  expect((await week).status()).toBe(200)
  await fits(page)
  expect(failures).toEqual([])
})
