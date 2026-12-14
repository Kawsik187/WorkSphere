import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
const baseURL = 'http://localhost:4175'
const db =
  process.env.TEST_WORKER_INDEX !== undefined
    ? process.env.WS_TEST_DB
    : 'ws_browser_' + randomUUID()
process.env.WS_TEST_DB = db
const env = {
  NODE_ENV: 'development',
  CLIENT_URL: baseURL,
  PORT: '4101',
  UPLOAD_DIRECTORY: '.local/' + db,
  SMTP_HOST: '',
  MONGODB_URI: 'mongodb://127.0.0.1:27081/' + db + '?replicaSet=rs0',
}
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 40000,
  globalTeardown: './e2e/teardown.js',
  use: {
    baseURL,
    channel: existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
      ? 'chrome'
      : undefined,
  },
  webServer: [
    { command: 'node server/src/server.js', env, url: 'http://127.0.0.1:4101/api/v1/ready' },
    { command: 'npm exec -w client -- vite preview --port 4175', env, url: baseURL },
  ],
})
