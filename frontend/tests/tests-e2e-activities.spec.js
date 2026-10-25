// A timed test that contains activities (non-code tasks), end to end against a REAL Frappe site with the real marker:
// the teacher picks two activity tasks from the Computer Basics course; the student solves one (a matching task) and gets the
// other (a quiz question) wrong; the marker marks both with the shared checker (no code is run); the teacher sees each answer in
// words; the student sees the score. Same variables as tests-e2e.spec.js.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { solveTask } from './helpers/solveTask.js'

const BASE = process.env.CODELAB_URL
const { CODELAB_TEACHER: TEACHER, CODELAB_TEACHER_PASSWORD: TEACHER_PASSWORD, CODELAB_STUDENT: STUDENT, CODELAB_STUDENT_PASSWORD: STUDENT_PASSWORD, CODELAB_SITE: SITE } = process.env
test.skip(!BASE || !TEACHER || !TEACHER_PASSWORD || !STUDENT || !STUDENT_PASSWORD, 'set CODELAB_URL, CODELAB_TEACHER(_PASSWORD) and CODELAB_STUDENT(_PASSWORD)')
test.use({ baseURL: BASE, extraHTTPHeaders: SITE ? { 'X-Frappe-Site-Name': SITE } : {} })
test.describe.configure({ mode: 'serial' })
test.setTimeout(150_000)

const lesson = JSON.parse(readFileSync(new URL('../src/lessons/cb-01-parts-of-a-computer.json', import.meta.url), 'utf8'))
const match = lesson.tasks.find((t) => t.id === 'devices')
const pad = (n) => String(n).padStart(2, '0')
const local = (ms) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const title = `E2E activities ${Date.now()}`
let testId

async function signIn(page, usr, pwd) {
  await page.goto('/codelab#/login')
  await page.getByLabel('Email or username').fill(usr)
  await page.getByLabel('Password', { exact: true }).fill(pwd)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL(/#\/(home|teacher)/)
}

test('the teacher puts two activity tasks into a test', async ({ browser }) => {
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
  await page.locator('#browse-course').selectOption({ label: 'Computer Basics and Digital Literacy' })
  await page.locator('.browser-lesson > summary', { hasText: 'Parts of a computer' }).click()
  const tasks = page.locator('.browser-lesson', { hasText: 'Parts of a computer' }).locator('.browser-task')
  await expect(tasks.first()).toContainText('Matching') // the type is shown as a badge
  await tasks.nth(0).getByRole('button', { name: 'Add to test', exact: true }).click()
  await tasks.nth(2).getByRole('button', { name: 'Add to test', exact: true }).click()
  await page.locator('.marks-input').nth(0).fill('4')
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

test('the student solves one and misses the other; nothing secret is on the wire', async ({ browser }) => {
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
  for (const secret of ['"correct"', '"explanation"', '"solution"', 'The CPU is the computer']) expect(session).not.toContain(secret)
  expect(session).toContain('"task_type":"match"')

  // question 1: the matching task, solved with real clicks
  await expect(page.locator('.task-workspace')).toBeVisible()
  await solveTask(page, 'match', match.spec, match.solution)
  await expect(page.locator('.save-indicator')).toContainText('Saved', { timeout: 15_000 })
  // question 2: the quiz, answered wrongly
  await page.locator('.test-nav-btn').nth(1).click()
  await page.locator('.task-workspace').getByText('It plays music', { exact: true }).click()
  await expect(page.locator('.save-indicator')).toContainText('Saved', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit my test' }).click()
  await expect(page.getByRole('heading', { name: 'Test submitted' })).toBeVisible({ timeout: 30_000 })
  expect(crashes).toEqual([])
  await page.context().close()
})

test('the marker marks both without running code; the teacher reads each answer in words; the student sees the result', async ({ browser }) => {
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
  await expect(blocks.nth(0).locator('.task-answer-view').first()).toContainText('Keyboard → Type letters and numbers')
  await expect(blocks.nth(0)).toContainText('4 / 4')
  await expect(blocks.nth(1).locator('.task-answer-view').first()).toContainText('It plays music')
  await expect(blocks.nth(1)).toContainText('0 / 4')
  await teacher.keyboard.press('Escape')
  await teacher.getByRole('button', { name: 'Release all results' }).click()
  await teacher.context().close()

  const student = await (await browser.newContext()).newPage()
  await signIn(student, STUDENT, STUDENT_PASSWORD)
  await student.locator('.test-row', { hasText: title }).getByRole('link', { name: 'View result' }).click()
  await student.waitForSelector('.result-summary')
  await expect(student.locator('.result-big')).toContainText('4')
  const page = await student.content()
  expect(page).not.toContain('SOLUTION')
  await student.context().close()
})
