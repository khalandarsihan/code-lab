// Takes the screenshots used in the README (docs/screenshots) from the app in Frappe mode, running against the
// mock site with its demo data. Needs a Chromium: PW_CHROMIUM_PATH=/path/to/chrome npm run screenshots
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createMockServer } from '../tests/mock-frappe/server.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, '..', 'docs', 'screenshots')
mkdirSync(out, { recursive: true })

execSync('npm run build:frappe-test', { cwd: root, stdio: 'ignore' })
const password = `shot-${Math.random().toString(36).slice(2)}`
const { server } = createMockServer({ buildDir: join(root, 'dist-frappe-test'), password })
await new Promise((resolve) => server.listen(0, resolve))
const base = `http://localhost:${server.address().port}/codelab`

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined })
async function open(user) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  await page.goto(`${base}#/login`)
  if (!user) return page
  await page.getByLabel('Email or username').fill(user)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(/#\/(home|teacher)/)
  return page
}
const shot = (page, name, options = {}) => page.screenshot({ path: join(out, `${name}.png`), ...options })

let page = await open(null)
await page.getByRole('heading', { name: 'Welcome back' }).waitFor()
await shot(page, 'login')

page = await open('student2@codelab.test')
await page.getByRole('heading', { name: 'My courses' }).waitFor()
await page.waitForTimeout(500)
await shot(page, 'student-home', { fullPage: true })

await page.goto(`${base}#/course/python-basics`)
await page.getByRole('heading', { name: 'Lessons' }).waitFor()
await shot(page, 'course')

await page.goto(`${base}#/course/python-basics/lesson/py-loops`)
await page.getByRole('heading', { name: /^Task \d/, level: 2 }).waitFor()
await page.getByText('Loading Python').waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {})
await shot(page, 'lesson')

page = await open('teacher@codelab.test')
await page.getByRole('table').waitFor()
await shot(page, 'teacher-home')

await browser.close()
server.close()
console.log(`screenshots written to ${out}`)
