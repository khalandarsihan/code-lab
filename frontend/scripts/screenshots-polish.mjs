// Screenshots of the main screens in the light theme, the dark theme and Arabic (right to left): docs/screenshots/polish-<screen>-<light|dark|ar>.png
// Taken from the app in Frappe mode against the mock site with its demo data.
//   PW_CHROMIUM_PATH=/path/to/chrome npm run screenshots:polish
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

const VARIANTS = [
  { name: 'light', theme: 'light', lang: 'en' },
  { name: 'dark', theme: 'dark', lang: 'en' },
  { name: 'ar', theme: 'light', lang: 'ar' },
]

async function passTasks(page, lessonId, count) {
  await page.evaluate(async ({ lessonId, count }) => {
    const info = await (await fetch('/api/method/codelab.api.get_session_info')).json()
    const lesson = (await (await fetch(`/api/method/codelab.api.get_lesson?lesson_id=${lessonId}`)).json()).message
    for (const task of lesson.tasks.slice(0, count)) {
      const total = task.type && task.type !== 'code' ? 1 : task.tests.length
      await fetch('/api/method/codelab.api.save_attempt', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': info.message.csrf_token }, body: JSON.stringify({ lesson_id: lessonId, task_id: task.id, code: '{}', tests_passed: total, tests_total: total }) })
    }
  }, { lessonId, count })
}

const SCREENS = [
  { name: 'login', user: null, path: '/login', ready: 'form button[type="submit"]' },
  { name: 'home', user: 'student2@codelab.test', path: '/home', ready: 'section#rewards', full: true },
  { name: 'course', user: 'student2@codelab.test', path: '/course/robot-challenges', ready: 'main h1' },
  { name: 'lab-quiz', user: 'student2@codelab.test', path: '/course/computer-basics/lesson/cb-01-parts-of-a-computer', ready: '[data-task-type="match"]' },
  { name: 'lab-navigation', user: 'student2@codelab.test', path: '/course/robot-navigation/lesson/rn-02-distance-sensors', pass: ['rn-02-distance-sensors', 1], ready: '[data-task-type="robot_nav"] .nav-svg' },
  { name: 'lab-sumo', user: 'student2@codelab.test', path: '/course/robot-challenges/lesson/rc-05-sumo-bots', pass: ['rc-05-sumo-bots', 1], ready: '[data-task-type="robot_sumo"] .nav-svg' },
  { name: 'lab-circuit', user: 'student2@codelab.test', path: '/course/circuits-basics/lesson/ce-02-switches-and-buttons', ready: '[data-task-type="circuit"] .circuit-board-wrap' },
  { name: 'lab-python', user: 'student2@codelab.test', path: '/course/python-basics/lesson/py-print-strings', ready: '.cm-editor' },
  { name: 'teacher-home', user: 'teacher@codelab.test', path: '/teacher', ready: 'table' },
]

for (const variant of VARIANTS) {
  for (const screen of SCREENS) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    await context.addInitScript(({ theme, lang }) => {
      localStorage.setItem('codelab.prefs.v1', JSON.stringify({ theme, sound: false, motion: 'system' }))
      localStorage.setItem('codelab.lang', lang)
    }, variant)
    const page = await context.newPage()
    page.setDefaultTimeout(60_000)
    await page.goto(`${base}#/login`)
    if (screen.user) {
      await page.getByLabel(/^(Email or username|البريد الإلكتروني أو اسم المستخدم)/).fill(screen.user)
      await page.getByLabel(/^(Password|كلمة المرور)$/).fill(password)
      await page.locator('form button[type="submit"]').click()
      await page.waitForURL(/#\/(home|teacher)/)
      if (screen.pass) await passTasks(page, ...screen.pass)
      await page.goto('about:blank')
      await page.goto(`${base}#${screen.path}`)
    }
    await page.locator(screen.ready).first().waitFor()
    await page.waitForTimeout(screen.name === 'lab-python' ? 1500 : 600)
    await page.screenshot({ path: join(out, `polish-${screen.name}-${variant.name}.png`), fullPage: Boolean(screen.full) })
    await context.close()
  }
}
await browser.close()
server.close()
console.log(`screenshots written to ${out}`)
