// Screenshots of the two robotics courses: both course pages and the new workspaces (docs/screenshots/robot-*.png, circuit-*.png),
// from the local demo build. Each is taken after the student has loaded a lesson's solution and run or tried it.
//   PW_CHROMIUM_PATH=/path/to/chrome npm run screenshots:robotics
import { execSync, spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, '..', 'docs', 'screenshots')
mkdirSync(out, { recursive: true })
execSync('npm run build', { cwd: root, stdio: 'ignore' })
const server = spawn('npx', ['vite', 'preview', '--port', '4175', '--strictPort'], { cwd: root, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 3000))
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined })

async function open(path, { lang = 'en', width = 1280, height = 900 } = {}) {
  const context = await browser.newContext({ viewport: { width, height } })
  await context.addInitScript((l) => localStorage.setItem('codelab.lang', l), lang)
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  page.setDefaultTimeout(15000)
  await page.goto(`http://localhost:4175/#${path}`)
  return page
}
const strings = (lang) => JSON.parse(readFileSync(join(root, 'src', 'i18n', 'locales', `${lang}.json`), 'utf8'))
const T = { en: strings('en'), ar: strings('ar') }
/** Pass the first `index` tasks with their solutions, then show the solution of the task on screen in the workspace. */
async function toTask(page, index, { lang = 'en', useSolution = true } = {}) {
  const lab = T[lang].lab
  const useIt = T[lang].tasks.putInWorkspace
  await page.locator('h2').first().waitFor()
  for (let i = 0; i <= index; i++) {
    if (i === index && !useSolution) break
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
/** Run the program in the workspace (not the replay in the solution panel) at full speed and wait for the ending. */
async function runRobot(page) {
  await page.getByRole('slider', { name: /Speed/ }).fill('5')
  await page.getByRole('group', { name: 'Run the robot' }).getByRole('button', { name: 'Run', exact: true }).click()
  await page.locator('.robot-ws .robot-message').waitFor({ timeout: 30000 })
}
const shot = async (page, name) => {
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(out, `${name}.png`) })
  console.log(name)
}

try {
  for (const [slug, name] of [['robot-grid-world', 'robot-course'], ['circuits-basics', 'circuits-course']]) {
    const page = await open(`/course/${slug}`, { height: 1000 })
    await page.locator('h1').waitFor()
    await shot(page, name)
    await page.context().close()
  }

  // robot: blocks, after a run (the staircase, with the robot's trail)
  let page = await open('/lesson/rg-03-loops', { width: 1400, height: 1150 })
  await toTask(page, 2)
  await runRobot(page)
  await page.getByRole('button', { name: 'Show as Python' }).click()
  await shot(page, 'robot-workspace-blocks')
  await page.context().close()

  // robot: the maze (blocks or text), with hidden worlds
  page = await open('/lesson/rg-06-mini-challenges', { width: 1400, height: 1150 })
  await toTask(page, 0)
  await runRobot(page)
  await page.getByRole('button', { name: 'Check my work' }).click()
  await page.locator('.results-pass').waitFor()
  await shot(page, 'robot-workspace-maze')
  // robot: the class leaderboard numbers (a new page: the fewest-steps task)
  await page.context().close()
  page = await open('/lesson/rg-06-mini-challenges', { width: 1400, height: 1150 })
  await toTask(page, 3)
  await page.getByRole('button', { name: 'Check my work' }).click()
  await page.locator('.robot-stat').waitFor()
  await shot(page, 'robot-leaderboard')
  await page.context().close()

  // robot: text mode (the last task of lesson 5)
  page = await open('/lesson/rg-05-functions', { width: 1400, height: 1150 })
  await toTask(page, 4)
  await runRobot(page)
  await shot(page, 'robot-workspace-text')
  await page.context().close()

  // circuit: the LED that burns out (starter), then protected
  page = await open('/lesson/ce-03-why-resistors', { width: 1400, height: 1500 })
  await toTask(page, 0, { useSolution: false })
  await page.getByRole('button', { name: 'Check my work' }).click()
  await page.locator('.circuit-says').waitFor()
  await shot(page, 'circuit-workspace-burned')
  await page.getByRole('button', { name: 'Show solution' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
  await page.getByRole('button', { name: 'Show it in the activity' }).click()
  await page.getByRole('button', { name: 'Check my work' }).click()
  await page.locator('.results-pass').waitFor()
  await shot(page, 'circuit-workspace')
  await page.context().close()

  // circuit: the night light in the dark
  page = await open('/lesson/ce-05-sensors', { width: 1400, height: 1500 })
  await toTask(page, 2)
  await page.getByRole('button', { name: 'Dark' }).click()
  await shot(page, 'circuit-workspace-sensor')
  await page.context().close()

  // right to left: a robot task and a circuit task
  page = await open('/lesson/rg-01-give-commands', { lang: 'ar', width: 1400, height: 1100 })
  await toTask(page, 1, { lang: 'ar' })
  await shot(page, 'robot-workspace-ar')
  await page.context().close()
  page = await open('/lesson/ce-01-what-is-a-circuit', { lang: 'ar', width: 1400, height: 1500 })
  await toTask(page, 2, { lang: 'ar' })
  await shot(page, 'circuit-workspace-ar')
  await page.context().close()
} finally {
  await browser.close()
  server.kill()
}
