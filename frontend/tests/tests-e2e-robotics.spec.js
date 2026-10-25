// A timed test that contains the two robotics task types, end to end against a REAL Frappe site with the real marker: the teacher
// picks a robot task and a circuit task; the student builds a block program (dragged with the mouse) and a circuit (with the lists),
// and submits; the marker marks both with the shared checkers (no code is run); the teacher sees the program with a replay and the
// circuit with its table; the student sees the score. Same variables as tests-e2e.spec.js.
//
// NOT RUN where this was written (no Frappe site there): run it against a bench before relying on timed tests with these types.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { solveTask } from './helpers/solveTask.js'

const BASE = process.env.CODELAB_URL
const { CODELAB_TEACHER: TEACHER, CODELAB_TEACHER_PASSWORD: TEACHER_PASSWORD, CODELAB_STUDENT: STUDENT, CODELAB_STUDENT_PASSWORD: STUDENT_PASSWORD, CODELAB_SITE: SITE } = process.env
test.skip(!BASE || !TEACHER || !TEACHER_PASSWORD || !STUDENT || !STUDENT_PASSWORD, 'set CODELAB_URL, CODELAB_TEACHER(_PASSWORD) and CODELAB_STUDENT(_PASSWORD)')
test.use({ baseURL: BASE, extraHTTPHeaders: SITE ? { 'X-Frappe-Site-Name': SITE } : {}, viewport: { width: 1400, height: 1300 } })
test.describe.configure({ mode: 'serial' })
test.setTimeout(180_000)

const read = (file) => JSON.parse(readFileSync(new URL(`../src/lessons/${file}`, import.meta.url), 'utf8'))
const robotLesson = read('rg-01-give-commands.json')
const circuitLesson = read('ce-01-what-is-a-circuit.json')
const robot = robotLesson.tasks.find((t) => t.id === 'straight')
const circuit = circuitLesson.tasks.find((t) => t.id === 'light-the-led')
const pad = (n) => String(n).padStart(2, '0')
const local = (ms) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const title = `E2E robotics ${Date.now()}`
let testId

async function signIn(page, usr, pwd) {
  await page.goto('/codelab#/login')
  await page.getByLabel('Email or username').fill(usr)
  await page.getByLabel('Password', { exact: true }).fill(pwd)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL(/#\/(home|teacher)/)
}

test('the teacher puts a robot task and a circuit task into a test', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage()
  const crashes = []
  page.on('pageerror', (e) => crashes.push(e.message))
  await signIn(page, TEACHER, TEACHER_PASSWORD)
  await page.goto('/codelab#/teacher/tests/new')
  await page.locator('#f-title').fill(title)
  await page.locator('#f-start').fill(local(Date.now() - 10 * 60_000))
  await page.locator('#f-end').fill(local(Date.now() + 3 * 3600_000))
  await page.locator('#f-duration').fill('30')
  await page.locator('#f-release').selectOption('Manual')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.locator('.class-pick input[type=checkbox]').first().check()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Pick lesson tasks' }).click()
  await page.locator('#browse-course').selectOption({ label: 'Robot Grid World' })
  await page.locator('.browser-lesson > summary', { hasText: 'Give commands' }).click()
  const robotTasks = page.locator('.browser-lesson', { hasText: 'Give commands' }).locator('.browser-task')
  await expect(robotTasks.first()).toContainText('Robot program') // the type is shown as a badge
  await robotTasks.nth(0).getByRole('button', { name: 'Add to test', exact: true }).click()
  await page.locator('#browse-course').selectOption({ label: 'Circuits and Electronics Basics' })
  await page.locator('.browser-lesson > summary', { hasText: 'What is a circuit?' }).click()
  const circuitTasks = page.locator('.browser-lesson', { hasText: 'What is a circuit?' }).locator('.browser-task')
  await expect(circuitTasks.nth(2)).toContainText('Circuit')
  await circuitTasks.nth(2).getByRole('button', { name: 'Add to test', exact: true }).click()
  await page.locator('.marks-input').nth(0).fill('4')
  await page.locator('.marks-input').nth(1).fill('6')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await page.waitForSelector('.tests-table')
  const row = page.locator('.tests-table tbody tr', { hasText: title })
  await expect(row).toBeVisible()
  testId = (await row.locator('th a').getAttribute('href')).match(/tests\/([^/]+)/)[1]
  expect(crashes).toEqual([])
  await page.context().close()
})

test('the student builds both; nothing secret is on the wire', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage()
  const crashes = []
  page.on('pageerror', (e) => crashes.push(e.message))
  await signIn(page, STUDENT, STUDENT_PASSWORD)
  await page.waitForSelector('.test-row')
  await page.locator('.test-row', { hasText: title }).getByRole('link', { name: 'Start' }).click()
  await page.locator('input[type=checkbox]').check()
  await page.locator('.test-start button').click()
  await page.waitForSelector('.test-bar')
  const session = await page.evaluate(async (id) => (await fetch(`/api/method/codelab.api.get_test_session?test=${id}`)).text(), testId)
  for (const secret of ['hiddenWorlds', '"expect"', '"solution"', '"rules"', 'move_forward(4)']) expect(session).not.toContain(secret)
  expect(session).toContain('"task_type":"robot_grid"')
  expect(session).toContain('"task_type":"circuit"')
  // question 1: blocks, dragged out of the toolbox
  await expect(page.locator('.task-workspace')).toBeVisible()
  await solveTask(page, 'robot_grid', robot.spec, robot.solution)
  await expect(page.locator('.save-indicator')).toContainText('Saved', { timeout: 15_000 })
  // question 2: the circuit, joined with the lists
  await page.locator('.test-nav-btn').nth(1).click()
  await solveTask(page, 'circuit', circuit.spec, circuit.solution)
  await expect(page.locator('.save-indicator')).toContainText('Saved', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit my test' }).click()
  await expect(page.getByRole('heading', { name: 'Test submitted' })).toBeVisible({ timeout: 30_000 })
  expect(crashes).toEqual([])
  await page.context().close()
})

test('the marker marks both; the teacher sees the program with a replay and the circuit with its table', async ({ browser }) => {
  const teacher = await (await browser.newContext()).newPage()
  await signIn(teacher, TEACHER, TEACHER_PASSWORD)
  await teacher.goto(`/codelab#/teacher/tests/${testId}/results`)
  const marked = () => teacher.locator('.student-table tbody tr', { hasText: 'Marked' })
  await expect(async () => {
    await teacher.reload()
    await teacher.waitForSelector('.student-table')
    await expect(marked()).toHaveCount(1, { timeout: 2000 })
  }).toPass({ timeout: 100_000, intervals: [3000] })
  await marked().locator('.student-link').click()
  await teacher.waitForSelector('.answer-block')
  const blocks = teacher.locator('.answer-block')
  await expect(blocks.nth(0)).toContainText('4 / 4')
  await expect(blocks.nth(0).getByRole('region', { name: 'Replay of the run' })).toBeVisible()
  await expect(blocks.nth(0)).toContainText('Used 1 blocks and 4 steps.')
  await expect(blocks.nth(1)).toContainText('6 / 6')
  await expect(blocks.nth(1).locator('.circuit-table')).toBeVisible()
  await teacher.keyboard.press('Escape')
  await teacher.getByRole('button', { name: 'Release all results' }).click()
  await teacher.context().close()

  const student = await (await browser.newContext()).newPage()
  await signIn(student, STUDENT, STUDENT_PASSWORD)
  await student.locator('.test-row', { hasText: title }).getByRole('link', { name: 'View result' }).click()
  await student.waitForSelector('.result-summary')
  await expect(student.locator('.result-big')).toContainText('10')
  const page = await student.content()
  expect(page).not.toContain('hiddenWorlds')
  await student.context().close()
})
