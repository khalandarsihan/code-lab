import { defineConfig } from '@playwright/test'

// Set PW_CHROMIUM_PATH to use an already-installed Chromium (no download needed).
const executablePath = process.env.PW_CHROMIUM_PATH || undefined

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  testIgnore: ['**/frappe-e2e.spec.js', '**/app-e2e.spec.js', '**/catalogue-layout.spec.js', '**/a11y.spec.js', '**/new-courses-e2e.spec.js', '**/a11y-job6.spec.js', '**/python-path.spec.js', '**/web-checks-browser.spec.js'], // those need a Frappe site / the mock site: npm run test:e2e:frappe / test:app
  timeout: 120_000,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
