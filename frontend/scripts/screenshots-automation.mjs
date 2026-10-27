// Screenshots of the two Job 6 courses and their new workspaces, in the light theme, the dark theme and Arabic (right to left):
// docs/screenshots/job6-<screen>-<light|dark|ar>.png, from the local demo build. Each workspace is shown after the student has loaded
// the lesson's solution and run it (the replay slider is moved to a moment worth seeing).
//   PW_CHROMIUM_PATH=/path/to/chrome npm run screenshots:automation            (all)
//   PW_CHROMIUM_PATH=/path/to/chrome node scripts/screenshots-automation.mjs greenhouse door   (only these screens)
import { execSync, spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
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
const lesson = (id) => JSON.parse(readFileSync(join(root, 'src', 'lessons', `${id}.json`), 'utf8'))

const VARIANTS = [
  { name: 'light', theme: 'light', lang: 'en' },
  { name: 'dark', theme: 'dark', lang: 'en' },
  { name: 'ar', theme: 'light', lang: 'ar' },
]

/** Pass the first `index` tasks with their solutions, then put the solution of task `index` into the workspace. */
async function toTask(page, index, lang) {
  const lab = T[lang].lab
  const useIt = T[lang].tasks.putInWorkspace
  await page.locator('h2').first().waitFor()
  for (let i = 0; i <= index; i++) {
    await page.getByRole('button', { name: lab.showSolution }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: lab.showSolution }).click()
    await page.getByRole('button', { name: useIt }).click()
    if (i < index) {
      await page.getByRole('button', { name: lab.check }).click()
      await page.locator('.results-pass').waitFor()
      await page.getByRole('button', { name: lab.next.replace(/ ?[→←]/, '') }).click()
    }
  }
}
/** Run the program at the top speed, wait for the plain-language feedback, then move the replay to `at` (0..1 of the run). */
async function runAuto(page, lang, at) {
  const ws = page.locator('.task-workspace')
  await ws.getByRole('button', { name: '8×' }).click()
  await ws.getByRole('group', { name: T[lang].auto.controls.label }).getByRole('button', { name: T[lang].nav.controls.run, exact: true }).click()
  await ws.locator('.auto-feedback').waitFor({ timeout: 60000 })
  const slider = ws.locator('input[type=range]').first()
  const max = Number(await slider.getAttribute('max'))
  await slider.fill(String(Math.round(max * at)))
}

const SCREENS = [
  { name: 'course-robotics-society', path: '/course/robotics-society', ready: 'main h1', height: 1100 },
  { name: 'course-smart-systems', path: '/course/smart-systems', ready: 'main h1', height: 1100 },
  { name: 'workshop', path: '/lesson/rs-02-safe-robots', task: ['rs-02-safe-robots', 'workshop-hazards'], ready: '.task-mock', check: true, height: 1000 },
  { name: 'flowchart', path: '/lesson/sm-02-algorithms-and-flowcharts', task: ['sm-02-algorithms-and-flowcharts', 'complete-the-chart'], ready: '.fc-svg', height: 1200 },
  { name: 'trace', path: '/lesson/sm-02-algorithms-and-flowcharts', task: ['sm-02-algorithms-and-flowcharts', 'trace-loop'], ready: '.tt-table', check: true, wrong: '3.total', height: 1000 },
  { name: 'greenhouse', path: '/lesson/sm-05-smart-greenhouse', task: ['sm-05-smart-greenhouse', 'greenhouse-full'], ready: '.auto-svg', run: 0.62, height: 1500 },
  { name: 'junction', path: '/lesson/sm-04-traffic-light-controller', task: ['sm-04-traffic-light-controller', 'timed-sequence'], ready: '.auto-svg', run: 0.4, height: 1500 },
  { name: 'door', path: '/lesson/sm-06-mini-projects', task: ['sm-06-mini-projects', 'automatic-door'], ready: '.auto-svg', run: 0.22, height: 1500 },
  { name: 'alarm', path: '/lesson/sm-06-mini-projects', task: ['sm-06-mini-projects', 'burglar-alarm'], ready: '.auto-svg', run: 0.34, height: 1500 },
]
const only = process.argv.slice(2)

try {
  for (const variant of VARIANTS) {
    for (const screen of SCREENS) {
      if (only.length && !only.includes(screen.name)) continue
      const context = await browser.newContext({ viewport: { width: 1280, height: screen.height ?? 1000 } })
      await context.addInitScript(({ theme, lang }) => {
        localStorage.setItem('codelab.prefs.v1', JSON.stringify({ theme, sound: false, motion: 'system' }))
        localStorage.setItem('codelab.lang', lang)
      }, variant)
      const page = await context.newPage()
      page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
      page.setDefaultTimeout(30000)
      await page.goto(`http://localhost:4176/#${screen.path}`)
      if (screen.task) {
        const l = lesson(screen.task[0])
        await toTask(page, l.tasks.findIndex((t) => t.id === screen.task[1]), variant.lang)
        if (screen.wrong) {
          // one wrong cell, so the screenshot shows the per-cell marks
          const cell = page.locator(`input[id$="-${screen.wrong}"]`)
          await cell.fill('99')
        }
        if (screen.run !== undefined) await runAuto(page, variant.lang, screen.run)
        if (screen.check) await page.getByRole('button', { name: T[variant.lang].lab.check }).click()
      }
      await page.locator(screen.ready).first().waitFor()
      await page.waitForTimeout(700)
      const file = join(out, `job6-${screen.name}-${variant.name}.png`)
      if (screen.task) await page.locator('.task-workspace').screenshot({ path: file })
      else await page.screenshot({ path: file })
      console.log(`job6-${screen.name}-${variant.name}`)
      await context.close()
    }
  }
} finally {
  await browser.close()
  server.kill()
}
