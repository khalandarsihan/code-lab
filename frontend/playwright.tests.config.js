import { defineConfig } from '@playwright/test'

// Timed tests end to end against a running Frappe site with a marker (see tests/tests-e2e.spec.js for the variables).
const executablePath = process.env.PW_CHROMIUM_PATH || undefined

export default defineConfig({
  testDir: './tests',
  testMatch: '**/tests-e2e*.spec.js',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: { actionTimeout: 15_000, screenshot: 'only-on-failure', launchOptions: executablePath ? { executablePath } : {} },
})
