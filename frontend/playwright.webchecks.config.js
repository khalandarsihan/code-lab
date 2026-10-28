import { defineConfig } from '@playwright/test'

// Real-browser checks of the web checker and of the web courses (no app server needed).
// Set PW_CHROMIUM_PATH to use an already-installed Chromium.
const executablePath = process.env.PW_CHROMIUM_PATH || undefined

export default defineConfig({
  testDir: './tests',
  testMatch: '**/web-checks-browser.spec.js',
  timeout: 120_000,
  reporter: [['list']],
  use: { launchOptions: executablePath ? { executablePath } : {} },
})
