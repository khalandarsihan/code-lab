import { defineConfig } from '@playwright/test'

// End-to-end tests against a running Frappe site (see tests/frappe-e2e.spec.js for the variables).
const executablePath = process.env.PW_CHROMIUM_PATH || undefined

export default defineConfig({
  testDir: './tests',
  testMatch: '**/frappe-e2e.spec.js',
  timeout: 180_000,
  reporter: [['list']],
  use: { launchOptions: executablePath ? { executablePath } : {} },
})
