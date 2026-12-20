import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import mongoose from 'mongoose'
import bcrypt from 'bcrypt'
import { randomUUID } from 'node:crypto'
import { connect, User } from '../server/src/models/index.js'
import { create } from '../server/src/services/tenants.js'
import { repository } from '../server/src/repositories/index.js'
import { login } from '../server/src/services/auth.js'

test('owner pages fit a small phone and expose accessible controls', async ({ page }) => {
  test.setTimeout(120000)
  const db = process.env.WS_TEST_DB
  if (!/^ws_browser_[a-f0-9-]{36}$/.test(db)) throw Error('Invalid test database')
  await connect('mongodb://127.0.0.1:27081/' + db + '?replicaSet=rs0')
  try {
    const email = 'audit@example.org',
      password = randomUUID()
    const user = await User.create({
      name: 'Review Owner',
      email,
      isEmailVerified: true,
      passwordHash: await bcrypt.hash(password, 5),
    })
    const tenant = await create(user, { name: 'Product Design Operations', slug: 'review-team' })
    const repo = repository(tenant._id)
    await repo.billing.update({}, { plan: 'Pro' })
    await repo.projects.create({
      name: 'Catalog',
      key: 'CAT',
      visibility: 'Workspace',
      status: 'Active',
      memberIds: [user.id],
    })
    const { refreshToken } = await login({ email, password }, 'Browser review')
    await page
      .context()
      .addCookies([
        {
          name: 'ws_refresh',
          value: refreshToken,
          domain: 'localhost',
          path: '/api/v1/auth',
          httpOnly: true,
          sameSite: 'Strict',
        },
      ])
  } finally {
    await mongoose.disconnect()
  }
  const failures = []
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes('/api/'))
      failures.push([r.status(), new URL(r.url()).pathname])
  })
  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const section of [
    'dashboard',
    'projects',
    'tasks',
    'board',
    'calendar',
    'analytics',
    'workload',
    'risks',
    'team',
    'profile',
    'billing',
    'security',
    'settings',
    'notifications',
    'preferences',
    'automations',
  ]) {
    // Keep one session across sections so page reloads don't exhaust the shared refresh limit.
    const path = '/app/review-team/' + section
    if (section === 'dashboard') {
      await page.goto(path)
    } else if (section === 'preferences') {
      await page.getByRole('link', { name: 'Preferences', exact: true }).click()
    } else {
      await page.getByRole('button', { name: 'Open navigation' }).click()
      await page.getByRole('dialog').locator(`a[href="${path}"]`).click()
    }
    await expect(page).toHaveURL(path)
    await expect(page.locator('.pageTitle h1'), section).toBeVisible()
    await expect(page.getByText('Opening workspace…')).toHaveCount(0)
    await expect(page.locator('.content [role=status].animate-pulse')).toHaveCount(0)
    await expect(page.getByText(/403 ·|404 ·|Something went wrong/)).toHaveCount(0)
    if (section === 'team') {
      await page.keyboard.press('Control+k')
      await page.getByRole('searchbox', { name: 'Search workspace' }).fill('Review Owner')
      await page.getByRole('button', { name: 'Member · Review Owner' }).click()
      await expect(page.getByRole('dialog', { name: 'Review Owner' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect.soft(width, section).toBeLessThanOrEqual(360)
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    for (const v of violations)
      failures.push([section, v.id, v.nodes.slice(0, 2).map((n) => n.target)])
  }
  expect(failures).toEqual([])
})
