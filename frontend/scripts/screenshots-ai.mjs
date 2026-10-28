// Screenshots of the course AI Awareness and its new workspaces, in the light theme, the dark theme and Arabic (right to left):
// docs/screenshots/job8-<screen>-<light|dark|ar>.png, from the local demo build. Each workspace is shown after the student has loaded
// the lesson's solution and pressed Check.
//   PW_CHROMIUM_PATH=/path/to/chrome npm run screenshots:ai            (all)
//   PW_CHROMIUM_PATH=/path/to/chrome node scripts/screenshots-ai.mjs tree intent   (only these screens)
import { execSync, spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, '..', 'docs', 'screenshots')
mkdirSync(out, { recursive: true })
execSync('npm run build', { cwd: root, stdio: 'ignore' })
const server = spawn('npx', ['vite', 'preview', '--port', '4177', '--strictPort'], { cwd: root, stdio: 'ignore' })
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

const SCREENS = [
  { name: 'course-ai-awareness', path: '/course/ai-awareness', ready: 'main h1', height: 1200 },
  { name: 'classify', path: '/lesson/aw-02-teach-a-classifier', task: ['aw-02-teach-a-classifier', 'more-examples'], ready: '.ml-predict', check: true, height: 2200 },
  { name: 'tricky', path: '/lesson/aw-02-teach-a-classifier', task: ['aw-02-teach-a-classifier', 'tricky-example'], ready: '.ml-predict', check: true, height: 1900 },
  { name: 'tree', path: '/lesson/aw-03-decision-trees', task: ['aw-03-decision-trees', 'better-tree'], ready: '.ml-tree', check: true, height: 2400 },
  { name: 'intent', path: '/lesson/aw-04-chatbots-rules-or-learning', task: ['aw-04-chatbots-rules-or-learning', 'side-by-side'], ready: '.ml-practice', check: true, height: 2600 },
  { name: 'aicheck', path: '/lesson/aw-05-can-we-trust-ai-answers', task: ['aw-05-can-we-trust-ai-answers', 'no-source'], ready: '.ml-aicard', check: true, height: 1700 },
  { name: 'challenge', path: '/lesson/aw-06-mini-challenges', task: ['aw-06-mini-challenges', 'tree-depth-two'], ready: '.ml-tree', check: true, height: 2400 },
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
      await page.goto(`http://localhost:4177/#${screen.path}`)
      if (screen.task) {
        const l = lesson(screen.task[0])
        await toTask(page, l.tasks.findIndex((t) => t.id === screen.task[1]), variant.lang)
        if (screen.check) await page.getByRole('button', { name: T[variant.lang].lab.check }).click()
      }
      await page.locator(screen.ready).first().waitFor()
      await page.waitForTimeout(700)
      const file = join(out, `job8-${screen.name}-${variant.name}.png`)
      if (screen.task) await page.locator('.task-workspace').screenshot({ path: file })
      else await page.screenshot({ path: file })
      console.log(`job8-${screen.name}-${variant.name}`)
      await context.close()
    }
  }
} finally {
  await browser.close()
  server.kill()
}
