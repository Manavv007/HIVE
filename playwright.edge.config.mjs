import { defineConfig } from '@playwright/test'

// Keep this separate from the local suite, which deliberately submits synthetic data.
process.env.HIVE_CHECK_EDGE = '1'
export default defineConfig({
  testDir: 'tests',
  testMatch: 'agents.spec.mjs',
  workers: 1,
  use: {
    browserName: 'chromium',
    serviceWorkers: 'block',
    launchOptions: { executablePath: process.env.CHROME_PATH || undefined },
  },
})
