// Screenshots of the SQL Intermediate and Advanced courses: course page and a lesson with a result, in the light theme, the dark theme
// and Arabic (right to left): docs/screenshots/sql-<intermediate|advanced>-<course|lesson>-<light|dark|ar>.png, from the local demo build.
//   PW_CHROMIUM_PATH=/path/to/chrome npm run screenshots:sql
import { execSync, spawn } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, '..', 'docs', 'screenshots')
mkdirSync(out, { recursive: true })
execSync('npm run build', { cwd: root, stdio: 'ignore' })
const server = spawn('npx', ['vite', 'preview', '--port', '4176', '--strictPort'], { cwd: root, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 3000))
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined })
const strings = (lang) => JSON.parse(readFileSync(join(root, 'src', 'i18n', 'locales', `${lang}.json`), 'utf8'))
const T = { en: strings('en'), ar: strings('ar') }
const lessons = readdirSync(join(root, 'src', 'lessons')).map((f) => JSON.parse(readFileSync(join(root, 'src', 'lessons', f), 'utf8')))
const MODES = [
  { name: 'light', theme: 'light', lang: 'en' },
  { name: 'dark', theme: 'dark', lang: 'en' },
  { name: 'ar', theme: 'light', lang: 'ar' },
]
// the lesson and the task whose solution is shown and run
const SHOTS = [
  { key: 'intermediate', course: 'sql-intermediate', lesson: 'sqli-subqueries', task: 2 },
  { key: 'advanced', course: 'sql-advanced', lesson: 'sqla-window-time', task: 1 },
]

try {
  for (const mode of MODES) {
    for (const shot of SHOTS) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
      await context.addInitScript(({ theme, lang }) => {
        localStorage.setItem('codelab.prefs.v1', JSON.stringify({ theme, sound: false, motion: 'system' }))
        localStorage.setItem('codelab.lang', lang)
      }, mode)
      const page = await context.newPage()
      page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
      page.setDefaultTimeout(20000)
      await page.goto(`http://localhost:4176/#/course/${shot.course}`)
      await page.locator('h1').first().waitFor()
      await page.waitForTimeout(500)
      await page.screenshot({ path: join(out, `sql-${shot.key}-course-${mode.name}.png`) })
      await page.goto(`http://localhost:4176/#/course/${shot.course}/lesson/${shot.lesson}`)
      await page.locator('h2').first().waitFor()
      const lab = T[mode.lang].lab
      const tasks = lessons.find((l) => l.id === shot.lesson).tasks
      for (let i = 0; i <= shot.task; i++) {
        if (tasks[i].type && tasks[i].type !== 'code') throw new Error('screenshot task must be code')
        await page.getByRole('button', { name: lab.showSolution }).click()
        await page.getByRole('alertdialog').getByRole('button', { name: lab.showSolution }).click()
        await page.getByRole('button', { name: lab.putInEditor }).click()
        if (i < shot.task) {
          await page.getByRole('button', { name: lab.check }).click()
          await page.locator('.results-pass').waitFor()
          await page.getByRole('button', { name: lab.next.replace(/ ?[→←]/, '') }).click()
        }
      }
      await page.getByRole('button', { name: lab.run }).click()
      await page.locator('.sql-table').first().waitFor()
      await page.getByRole('button', { name: lab.check }).click()
      await page.locator('.results-pass').waitFor()
      await page.waitForTimeout(500)
      await page.screenshot({ path: join(out, `sql-${shot.key}-lesson-${mode.name}.png`) })
      console.log(shot.key, mode.name)
      await context.close()
    }
  }
} finally {
  await browser.close()
  server.kill()
}
