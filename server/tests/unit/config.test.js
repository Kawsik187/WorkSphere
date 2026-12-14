import { it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
const key = () => randomBytes(32).toString('hex')
it('fails closed when production secrets are absent or reused', () => {
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    JWT_ACCESS_SECRET: '',
    JWT_REFRESH_SECRET: '',
    CLIENT_URL: 'https://app.example.org',
    MONGODB_URI: 'mongodb://localhost/test',
    SMTP_HOST: 'localhost',
  }
  const check = () =>
    spawnSync(
      process.execPath,
      ['--input-type=module', '-e', "import './server/src/config/index.js'"],
      { env },
    ).status
  expect(check()).not.toBe(0)
  env.JWT_ACCESS_SECRET = env.JWT_REFRESH_SECRET = key()
  expect(check()).not.toBe(0)
  env.JWT_REFRESH_SECRET = key()
  expect(check()).toBe(0)
})
