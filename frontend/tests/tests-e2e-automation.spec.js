// A timed test that contains the two Job 6 task types, end to end against a REAL Frappe site with the real marker: the teacher picks a
// control-program task and a trace-table task from the Smart Systems course; the student writes the program (as text) and fills the table
// and submits; the marker marks both with the shared checkers (the hidden scenarios are run on the server, no code is executed); the teacher
// sees the program with a replay and the table; the student sees the score and nothing secret. Same variables as tests-e2e.spec.js.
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
test.setTimeout(240_000)

const read = (file) => JSON.parse(readFileSync(new URL(`../src/lessons/${file}`, import.meta.url), 'utf8'))
const lamp = read('sm-01-inputs-processes-outputs.json').tasks.find((t) => t.id === 'lamp-when-dark')
const trace = read('sm-02-algorithms-and-flowcharts.json').tasks.find((t) => t.id === 'trace-loop')
const pad = (n) => String(n).padStart(2, '0')
const local = (ms) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const title = `E2E automation ${Date.now()}`
let testId

async function signIn(page, usr, pwd) {
  await page.goto('/codelab#/login')
  await page.getByLabel('Email or username').fill(usr)
  await page.getByLabel('Password', { exact: true }).fill(pwd)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL(/#\/(home|teacher)/)
}

test('the teacher puts a control-program task and a trace-table task into a test', async ({ browser }) => {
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
  await page.locator('#browse-course').selectOption({ label: 'Smart Systems and Automation' }) // the course is in the picker
  await page.locator('.browser-lesson > summary', { hasText: 'Inputs, processes, outputs' }).click()
  const lampTasks = page.locator('.browser-lesson', { hasText: 'Inputs, processes, outputs' }).locator('.browser-task')
  await lampTasks.nth(4).getByRole('button', { name: 'Add to test', exact: true }).click()
  await page.locator('.browser-lesson > summary', { hasText: 'Algorithms and flowcharts' }).click()
  const traceTasks = page.locator('.browser-lesson', { hasText: 'Algorithms and flowcharts' }).locator('.browser-task')
  await traceTasks.nth(4).getByRole('button', { name: 'Add to test', exact: true }).click()
  await page.locator('.marks-input').nth(0).fill('6')
  await page.locator('.marks-input').nth(1).fill('4')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await page.waitForSelector('.tests-table')
  const row = page.locator('.tests-table tbody tr', { hasText: title })
  await expect(row).toBeVisible()
  testId = (await row.locator('th a').getAttribute('href')).match(/tests\/([^/]+)/)[1]
  expect(crashes).toEqual([])
  await page.context().close()
})

test('the student writes the program and fills the table; nothing secret is on the wire', async ({ browser }) => {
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
  for (const secret of ['hiddenScenarios', 'cloudy day', 'short winter day', '"solution"', 'read_sensor("light") < 40']) expect(session).not.toContain(secret)
  expect(session).toContain('"task_type":"automation"')
  expect(session).toContain('"task_type":"trace_table"')
  await expect(page.locator('.task-workspace')).toBeVisible()
  await solveTask(page, 'automation', lamp.spec, lamp.solution)
  await expect(page.locator('.save-indicator')).toContainText('Saved', { timeout: 15_000 })
  await page.locator('.test-nav-btn').nth(1).click()
  await solveTask(page, 'trace_table', trace.spec, trace.solution)
  await expect(page.locator('.save-indicator')).toContainText('Saved', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit my test' }).click()
  await expect(page.getByRole('heading', { name: 'Test submitted' })).toBeVisible({ timeout: 30_000 })
  expect(crashes).toEqual([])
  await page.context().close()
})

test('the marker marks both; the teacher sees the program with a replay and the table', async ({ browser }) => {
  const teacher = await (await browser.newContext()).newPage()
  await signIn(teacher, TEACHER, TEACHER_PASSWORD)
  await teacher.goto(`/codelab#/teacher/tests/${testId}/results`)
  const marked = () => teacher.locator('.student-table tbody tr', { hasText: 'Marked' })
  await expect(async () => {
    await teacher.reload()
    await teacher.waitForSelector('.student-table')
    await expect(marked()).toHaveCount(1, { timeout: 2000 })
  }).toPass({ timeout: 120_000, intervals: [3000] })
  await marked().locator('.student-link').click()
  await teacher.waitForSelector('.answer-block')
  const blocks = teacher.locator('.answer-block')
  await expect(blocks.nth(0)).toContainText('6 / 6')
  await expect(blocks.nth(0).getByRole('region', { name: 'Replay of the run' })).toBeVisible()
  await expect(blocks.nth(1)).toContainText('4 / 4')
  await expect(blocks.nth(1).getByRole('table', { name: 'Trace table' })).toBeVisible()
  await teacher.keyboard.press('Escape')
  await teacher.getByRole('button', { name: 'Release all results' }).click()
  await teacher.context().close()

  const student = await (await browser.newContext()).newPage()
  await signIn(student, STUDENT, STUDENT_PASSWORD)
  await student.locator('.test-row', { hasText: title }).getByRole('link', { name: 'View result' }).click()
  await student.waitForSelector('.result-summary')
  await expect(student.locator('.result-big')).toContainText('10')
  const html = await student.content()
  expect(html).not.toContain('hiddenScenarios')
  await student.context().close()
})
