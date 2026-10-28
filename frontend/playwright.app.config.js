import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'

// Browser tests of the whole app in Frappe mode, against the mock site in tests/mock-frappe
// (the real server code is covered by the Python tests). Set PW_CHROMIUM_PATH to use an installed Chromium.
// Every run makes up a new password for the mock users; the tests read it from the environment.
process.env.MOCK_PASSWORD ||= randomUUID()
const PORT = 8765
const executablePath = process.env.PW_CHROMIUM_PATH || undefined

export default defineConfig({
  testDir: './tests',
  testMatch: ['**/app-e2e.spec.js', '**/a11y.spec.js', '**/catalogue-layout.spec.js', '**/new-courses-e2e.spec.js', '**/a11y-job6.spec.js', '**/python-path.spec.js', '**/institutes.spec.js'],
  timeout: 120_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    command: 'npm run build:frappe-test && node tests/mock-frappe/server.mjs',
    url: `http://localhost:${PORT}/codelab`,
    env: { PORT: String(PORT), MOCK_PASSWORD: process.env.MOCK_PASSWORD, MOCK_BUILD_DIR: 'dist-frappe-test' },
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
