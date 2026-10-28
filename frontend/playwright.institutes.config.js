import { defineConfig } from '@playwright/test'

// End-to-end test of institutes against a running Frappe site (see tests/institutes-e2e.spec.js for the variables).
const executablePath = process.env.PW_CHROMIUM_PATH || undefined

export default defineConfig({
  testDir: './tests',
  testMatch: '**/institutes-e2e.spec.js',
  timeout: 180_000,
  workers: 1,
  reporter: [['list']],
  use: { launchOptions: executablePath ? { executablePath } : {} },
})
