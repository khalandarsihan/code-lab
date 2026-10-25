// Screenshots of every task type (docs/screenshots/task-*.png), from the local demo build, each taken after the student has done
// the task and pressed Check (a hotspot is taken half done, so the "why" list shows). Also one Arabic, right-to-left, screenshot.
//   PW_CHROMIUM_PATH=/path/to/chrome npm run screenshots:tasks
import { execSync, spawn } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { solveTask } from '../tests/helpers/solveTask.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, '..', 'docs', 'screenshots')
mkdirSync(out, { recursive: true })
execSync('npm run build', { cwd: root, stdio: 'ignore' })
const server = spawn('npx', ['vite', 'preview', '--port', '4174', '--strictPort'], { cwd: root, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 3000))

const lessons = readdirSync(join(root, 'src', 'lessons')).sort().map((f) => JSON.parse(readFileSync(join(root, 'src', 'lessons', f), 'utf8')))
const first = new Map()
for (const lesson of lessons) lesson.tasks.forEach((task, index) => {
  const key = task.type === 'sort' ? `sort-${task.spec.buckets ? 'buckets' : 'order'}` : task.type
  if (task.type && task.type !== 'code' && !first.has(key)) first.set(key, { lesson, task, index })
})

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined })
async function open(lesson, index, lang = 'en') {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  await context.addInitScript((l) => localStorage.setItem('codelab.lang', l), lang)
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  await page.goto(`http://localhost:4174/#/lesson/${lesson.id}`)
  await page.locator('.task-workspace').waitFor()
  const check = lang === 'ar' ? null : page.getByRole('button', { name: 'Check my work' })
  for (let i = 0; i < index; i++) {
    await page.getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('button', { name: 'Show it in the activity' }).click()
    await check.click()
    await page.getByRole('button', { name: /^Next/ }).click()
  }
  return { page, check }
}

try {
  for (const [key, { lesson, task, index }] of first) {
    const { page, check } = await open(lesson, index)
    await page.locator('.task-workspace').waitFor()
    if (task.type === 'hotspot') {
      const marked = task.solution.selected.slice(0, 2)
      await solveTask(page, 'hotspot', task.spec, { selected: marked })
    } else await solveTask(page, task.type, task.spec, task.solution)
    await check.click()
    await page.waitForTimeout(400)
    await page.screenshot({ path: join(out, `task-${key}.png`) })
    console.log('task-' + key)
    await page.context().close()
  }
  // right to left
  const match = first.get('match')
  const { page } = await open(match.lesson, match.index, 'ar')
  await page.locator('.task-workspace').waitFor()
  await page.screenshot({ path: join(out, 'task-match-ar.png') })
  const sheet = await open(lessons.find((l) => l.id === 'cs-01-strong-passwords'), 0, 'ar')
  void sheet
} finally {
  await browser.close()
  server.kill()
}
