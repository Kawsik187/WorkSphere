import { test, expect } from '@playwright/test'
import { readdir, readFile } from 'node:fs/promises'
const email = (name) => process.env.WS_TEST_DB + '-' + name + '@example.org'
const button = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => button(p, name).click()
async function link(name, type) {
  for (const f of await readdir('.local/mail')) {
    const message = await readFile('.local/mail/' + f, 'utf8')
    if (message.startsWith(email(name) + '\n') && message.includes('/' + type + '#'))
      return message.split('\n').at(-1)
  }
  throw Error('No matching message')
}
async function register(page, name) {
  await page.getByLabel('Full name').fill(name === 'owner' ? 'Priya Rao' : 'Hari Kumar')
  await page.getByLabel('Email address').fill(email(name))
  await page.getByLabel('Password', { exact: true }).fill('Only for workspace tests!')
  await click(page, 'Create account')
  await expect(page.getByText('Verify your email', { exact: true })).toBeVisible()
  const mail = await page.context().newPage()
  await mail.goto(await link(name, 'verify-email'))
  await click(mail, 'Verify email')
  await expect(mail.getByText('Your email is verified.')).toBeVisible()
  await mail.close()
  if (name === 'employee')
    expect(new URL(page.url()).pathname).toEqual('/invite/technova-solutions')
  await click(page, 'Continue after verification')
}
test('onboard, switch, accept an invitation, verify RBAC, change role and remove access', async ({
  page,
  browser,
}) => {
  test.setTimeout(40000)
  await page.goto('/register')
  await register(page, 'owner')
  await page.getByLabel('Organization name').fill('TechNova Solutions')
  await click(page, 'Create workspace')
  await expect(page.getByText('Invite your team')).toBeVisible()
  await page.reload()
  await page.getByLabel('Email address').fill(email('employee'))
  await click(page, 'Send invitation')
  await click(page, 'Continue')
  await page.getByLabel('Project name').fill('Redesign onboarding')
  await page.getByLabel('Project template').selectOption('Software development')
  await click(page, 'Create project')
  await expect(page.getByText('Redesign onboarding')).toBeVisible()
  await page.getByText('Redesign onboarding').click()
  await expect(page.getByText('Plan sprint')).toBeVisible()
  await page.getByLabel('Switch workspace').selectOption('+')
  await page.getByLabel('Organization name').fill('CreativeLabs Studio')
  await click(page, 'Create workspace')
  await click(page, 'Skip for now')
  await expect(page.getByLabel('Project name')).toBeVisible()
  await click(page, 'Skip for now')
  await expect(page.getByText('No projects available yet.')).toBeVisible()
  await page.getByLabel('Switch workspace').selectOption('technova-solutions')
  await expect(page.getByText('Redesign onboarding')).toBeVisible()
  const other = await browser.newContext({
    baseURL: 'http://localhost:4175',
    viewport: { width: 375, height: 820 },
  })
  const employee = await other.newPage()
  await employee.goto(await link('employee', 'invite/technova-solutions'))
  await employee.getByRole('link', { name: 'Create account' }).click()
  await register(employee, 'employee')
  await expect(button(employee, 'Join workspace')).toBeVisible()
  await click(employee, 'Join workspace')
  await expect(employee.getByText('Redesign onboarding')).toBeVisible()
  expect(await employee.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
    true,
  )
  await expect(button(employee, 'Invite member')).toHaveCount(0)
  await employee.screenshot({ path: 'docs/screenshots/employee.png' })
  await employee.goto('/app/creativelabs-studio/dashboard')
  await expect(employee.getByText(/workspace or project unavailable/i)).toBeVisible()
  await employee.goto('/app/technova-solutions/settings')
  await expect(employee.getByText(/403/)).toBeVisible()
  await page.reload()
  await expect(page.getByText('Hari Kumar')).toBeVisible()
  await page.screenshot({ path: 'docs/screenshots/workspace.png' })
  await page.getByRole('link', { name: 'Manage', exact: true }).click()
  await click(page, 'Change role')
  await page.getByLabel('New role').selectOption('Manager')
  await click(page, 'Confirm')
  await expect(page.getByText('Manager', { exact: true }).filter({ visible: true })).toBeVisible()
  await employee.goto('/app/technova-solutions/dashboard')
  await expect(button(employee, 'New project')).toBeVisible()
  await click(page, 'Remove')
  await click(page, 'Confirm')
  await expect(page.getByText('Hari Kumar')).toHaveCount(0)
  await employee.reload()
  await expect(employee.getByText(/workspace or project unavailable/i)).toBeVisible()
  await other.close()
})
