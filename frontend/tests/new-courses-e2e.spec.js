// The two Job 6 courses in Frappe mode against the mock site: sign in as the demo student, open each course from the grade dropdown,
// and finish one task in each (the mock marks activities with the shared checkers, as the marker does). Run with `npm run test:app`.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { solveTask } from './helpers/solveTask.js'

const PASSWORD = process.env.MOCK_PASSWORD
const STUDENT = 'student1@codelab.test'
const lesson = (id) => JSON.parse(readFileSync(new URL(`../src/lessons/${id}.json`, import.meta.url), 'utf8'))

test.beforeEach(async ({ request }) => {
  await request.post('/__mock/reset')
})

async function signIn(page) {
  await page.goto('about:blank')
  await page.goto('/codelab#/login')
  await page.getByLabel('Email or username').fill(STUDENT)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/#\/home$/)
}

/** In Frappe mode a solution is only handed out after an attempt, so the earlier tasks are solved the way a student would. */
async function passEarlier(page, l, index) {
  for (let i = 0; i < index; i++) {
    const t = l.tasks[i]
    await expect(page.getByRole('heading', { name: `Task ${i + 1}`, level: 2 })).toBeVisible()
    await solveTask(page, t.type, t.spec, t.solution)
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-pass')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: /^Next/ }).click()
  }
}

const COURSES = [
  { title: 'Robotics and Society', slug: 'robotics-society', grades: ['6', '7', '8', '9', '10', '11', '12'], missing: ['4', '5'] },
  { title: 'Smart Systems and Automation', slug: 'smart-systems', grades: ['9', '10', '11'], missing: ['6', '7', '8', '12'] },
]

test.describe('the new courses in the grade dropdown', () => {
  for (const course of COURSES) {
    test(`${course.title}: shown for the grades of its band, under the Robotics chip, and opens`, async ({ page }) => {
      await signIn(page)
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Courses' }).click()
      const cards = page.getByRole('article')
      for (const grade of course.grades) {
        await page.getByLabel('Grade').selectOption(grade)
        await expect(cards.filter({ hasText: course.title })).toHaveCount(1)
      }
      for (const grade of course.missing) {
        await page.getByLabel('Grade').selectOption(grade)
        await expect(cards.filter({ hasText: course.title })).toHaveCount(0)
      }
      await page.getByLabel('Grade').selectOption(course.grades[0])
      await page.getByRole('button', { name: /^Robotics/ }).click()
      await expect(cards.filter({ hasText: course.title })).toHaveCount(1)
      await cards.filter({ hasText: course.title }).getByRole('link').first().click()
      await expect(page).toHaveURL(new RegExp(`#/course/${course.slug}$`))
      await expect(page.getByRole('heading', { name: course.title, level: 1 })).toBeVisible()
      await expect(page.getByRole('list', { name: 'Topics related to these curricula' })).toBeVisible()
    })
  }
})

test('Robotics and Society: finish a quiz task (the quiz is checked, and the teacher-review mark is not shown to students)', async ({ page }) => {
  const l = lesson('rs-01-robots-around-us')
  const task = l.tasks[0]
  await signIn(page)
  await page.goto(`/codelab#/course/robotics-society/lesson/${l.id}`)
  await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
  await solveTask(page, task.type, task.spec, task.solution)
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
  await page.goto('/codelab#/course/robotics-society')
  await expect(page.getByText('Teacher review recommended')).toHaveCount(0)
})

test('Robotics and Society: the workshop hotspot shows a pretend workshop and marks hazards', async ({ page }) => {
  const l = lesson('rs-02-safe-robots')
  const index = l.tasks.findIndex((t) => t.type === 'hotspot')
  await signIn(page)
  await page.goto(`/codelab#/course/robotics-society/lesson/${l.id}`)
  await passEarlier(page, l, index)
  await expect(page.locator('.task-workspace .mock-workshop')).toBeVisible()
  await solveTask(page, 'hotspot', l.tasks[index].spec, l.tasks[index].solution)
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
})

test('Smart Systems and Automation: write the lamp program, run it, and finish the task', async ({ page }) => {
  const l = lesson('sm-01-inputs-processes-outputs')
  const index = l.tasks.findIndex((t) => t.type === 'automation')
  await signIn(page)
  await page.goto(`/codelab#/course/smart-systems/lesson/${l.id}`)
  await passEarlier(page, l, index)
  const task = l.tasks[index]
  const ws = page.locator('.task-workspace')
  // Frappe mode: the page was sent the PUBLIC spec only
  await expect(ws.getByText(/also work in 2 other situations you cannot see/)).toBeVisible()
  const html = await page.content()
  expect(html).not.toContain('cloudy day')
  expect(html).not.toContain('short winter day')
  await solveTask(page, task.type, task.spec, task.solution)
  await ws.getByRole('button', { name: '8×' }).click()
  await ws.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(ws.locator('.auto-feedback')).toBeVisible({ timeout: 40_000 })
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 20_000 })
})

test('Smart Systems and Automation: a trace table is checked cell by cell', async ({ page }) => {
  const l = lesson('sm-02-algorithms-and-flowcharts')
  const index = l.tasks.findIndex((t) => t.type === 'trace_table')
  await signIn(page)
  await page.goto(`/codelab#/course/smart-systems/lesson/${l.id}`)
  await passEarlier(page, l, index)
  const task = l.tasks[index]
  const ws = page.locator('.task-workspace')
  await expect(ws.getByRole('table', { name: 'Trace table' })).toBeVisible()
  // one wrong cell: the page says which cell is wrong, and only that
  const cells = { ...task.solution.cells, '3.total': '99' }
  await solveTask(page, 'trace_table', task.spec, { cells })
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-fail')).toBeVisible()
  await expect(ws.locator('td.is-bad')).toHaveCount(1)
  await solveTask(page, 'trace_table', task.spec, task.solution)
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
})
