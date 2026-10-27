// Screenshots of the two web courses: docs/screenshots/job9b-<screen>-<light|dark|ar>.png, from the local demo build.
// A lesson screen is taken after the student has loaded the solution of the chosen task and pressed Run.
//   PW_CHROMIUM_PATH=/path/to/chrome npm run screenshots:web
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
const lesson = (file) => JSON.parse(readFileSync(join(root, 'src', 'lessons', `${file}.json`), 'utf8'))

const VARIANTS = [
  { name: 'light', theme: 'light', lang: 'en' },
  { name: 'dark', theme: 'dark', lang: 'en' },
  { name: 'ar', theme: 'light', lang: 'ar' },
]
const SCREENS = [
  { name: 'course-intermediate', path: '/course/web-intermediate', ready: 'main h1', height: 1200 },
  { name: 'course-advanced', path: '/course/web-advanced', ready: 'main h1', height: 1000 },
  { name: 'responsive-lesson', path: '/lesson/wi-responsive', file: 'web-int-08-responsive-design', task: 'breakpoint', height: 1250 },
  { name: 'project-checkpoint', path: '/lesson/wi-mini-project', file: 'web-int-10-mini-project-bakery-page', task: 'cp5-responsive', height: 1250 },
  { name: 'accordion-tabs', path: '/lesson/wa-accordion-tabs', file: 'web-adv-05-accessible-accordion-and-tabs', task: 'tabs-look', height: 1250 },
  { name: 'landing-page', path: '/lesson/wa-landing-page', file: 'web-adv-09-landing-page-project', task: 'cp4-theme', height: 1250 },
]
const only = process.argv.slice(2)

try {
  for (const variant of VARIANTS) {
    for (const screen of SCREENS) {
      if (only.length && !only.includes(screen.name)) continue
      const context = await browser.newContext({ viewport: { width: 1280, height: screen.height } })
      await context.addInitScript(({ theme, lang }) => {
        try {
          localStorage.setItem('codelab.prefs.v1', JSON.stringify({ theme, sound: false, motion: 'system' }))
          localStorage.setItem('codelab.lang', lang)
        } catch {
          /* the sandboxed preview frame has no storage */
        }
      }, variant)
      const page = await context.newPage()
      page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
      page.setDefaultTimeout(30000)
      await page.goto(`http://localhost:4177/#${screen.path}`)
      if (screen.file) {
        const lab = T[variant.lang].lab
        const index = lesson(screen.file).tasks.findIndex((t) => t.id === screen.task)
        await page.locator('h2').first().waitFor()
        for (let i = 0; i <= index; i++) {
          await page.getByRole('button', { name: lab.showSolution }).click()
          await page.getByRole('alertdialog').getByRole('button', { name: lab.showSolution }).click()
          await page.getByRole('button', { name: lab.putInEditors }).click()
          if (i < index) {
            await page.getByRole('button', { name: lab.check }).click()
            await page.locator('.results-pass').waitFor()
            await page.getByRole('button', { name: lab.next.replace(/ ?[→←]/, '') }).click()
          }
        }
        await page.getByRole('button', { name: lab.run }).click()
        await page.getByRole('button', { name: lab.check }).click()
        await page.locator('.results').first().waitFor()
      }
      await page.locator(screen.ready ?? 'main').first().waitFor()
      await page.waitForTimeout(700)
      const file = join(out, `job9b-${screen.name}-${variant.name}.png`)
      await page.screenshot({ path: file })
      console.log(`job9b-${screen.name}-${variant.name}`)
      await context.close()
    }
  }
} finally {
  await browser.close()
  server.kill()
}
