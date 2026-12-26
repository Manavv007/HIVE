import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.mjs',
  workers: 1,
  use: {
    browserName: process.env.HIVE_BROWSER || 'chromium',
    baseURL: 'http://localhost:4173',
    launchOptions: { executablePath: process.env.CHROME_PATH || undefined },
  },
  webServer: {
    command: 'node server/start.mjs',
    url: 'http://127.0.0.1:4173/',
    env: { HIVE_DB: ':memory:', CURATOR_KEY: 'local-test-only' },
    reuseExistingServer: false,
  },
})
