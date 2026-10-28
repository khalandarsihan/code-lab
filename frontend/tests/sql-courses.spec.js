// Job 9c: SQL Intermediate and SQL Advanced in the local demo. The first lesson of each course is completed with the
// solutions (code tasks through "Show solution", quiz tasks by clicking and typing), the courses are in the catalogue,
// a runaway query stops with a friendly message, and the per-task database reset applies the earlier tasks.
import { expect, test } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { solveTask } from './helpers/solveTask.js'

const dir = join(import.meta.dirname, '..', 'src', 'lessons')
const lessons = readdirSync(dir).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
const first = (course) => lessons.find((l) => l.course === course)
const isCode = (t) => !t.type || t.type === 'code'

for (const course of ['sql-intermediate', 'sql-advanced']) {
  test(`${course}: the first lesson is completed task by task`, async ({ page }) => {
    const lesson = first(course)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`/#/course/${course}/lesson/${lesson.id}`)
    await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
    for (let i = 0; i < lesson.tasks.length; i++) {
      const task = lesson.tasks[i]
      await expect(page.getByRole('heading', { name: `Task ${i + 1}`, level: 2 })).toBeVisible()
      if (isCode(task)) {
        await page.getByRole('button', { name: 'Check my work' }).click()
        await expect(page.locator('.results-fail')).toBeVisible({ timeout: 60_000 }) // the starter does not pass
        await page.getByRole('button', { name: 'Show solution' }).click()
        await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
        await page.getByRole('button', { name: /^Put this in my/ }).click()
        const run = page.getByRole('button', { name: /^▶ Run|^Running/ })
        await expect(run).toBeEnabled({ timeout: 60_000 })
        await run.click()
        await expect(page.getByRole('region', { name: 'Results' })).not.toContainText('Press Run to see')
        await expect(page.locator('.sql-results .console-error')).toHaveCount(0)
      } else {
        await solveTask(page, task.type, task.spec, task.solution)
      }
      await page.getByRole('button', { name: 'Check my work' }).click()
      await expect(page.locator('.results-pass')).toBeVisible({ timeout: 30_000 })
      if (i < lesson.tasks.length - 1) await page.getByRole('button', { name: /^Next/ }).click()
    }
    await expect(page.getByText('Lesson complete!')).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('the catalogue has one SQL card that opens a path page with the three levels as ordinary cards', async ({ page }) => {
  await page.goto('/#/courses')
  await page.getByRole('button', { name: /^Databases/ }).click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await page.getByRole('link', { name: /^SQL/ }).click()
  await expect(page).toHaveURL(/#\/path\/sql$/)
  await expect(page.getByRole('article')).toHaveCount(3)
  for (const title of ['SQL Fundamentals', 'SQL Intermediate', 'SQL Advanced']) await expect(page.getByRole('article').filter({ hasText: title })).toHaveCount(1)
  await page.getByRole('article').filter({ hasText: 'SQL Advanced' }).getByRole('link').first().click()
  await expect(page.getByRole('heading', { name: 'SQL Advanced', level: 1 })).toBeVisible()
})

test('a runaway recursive query stops with a friendly message, and the editor still works', async ({ page }) => {
  await page.goto('/#/course/sql-advanced/lesson/sqla-recursive')
  await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
  const editor = page.locator('.cm-content').first()
  await editor.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n) SELECT x FROM n')
  const run = page.getByRole('button', { name: /^▶ Run|^Running/ })
  await expect(run).toBeEnabled({ timeout: 60_000 })
  await run.click()
  await expect(page.locator('.sql-results .console-error')).toContainText('Your query was stopped', { timeout: 30_000 })
  await expect(page.locator('.sql-results .sql-tip')).toContainText('stop')
  await editor.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('SELECT COUNT(*) FROM people')
  await run.click()
  await expect(page.getByRole('region', { name: 'Results' })).toContainText('25')
})

test('Reset database on a later task applies the earlier tasks first', async ({ page }) => {
  await page.goto('/#/course/sql-advanced/lesson/sqla-triggers')
  const lesson = lessons.find((l) => l.id === 'sqla-triggers')
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('button', { name: /^Put this in my/ }).click()
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-pass')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: /^Next/ }).click()
  }
  await expect(page.getByRole('heading', { name: 'Task 3', level: 2 })).toBeVisible()
  await page.getByRole('button', { name: 'Reset database' }).click()
  await expect(page.getByText('Database reset for this task')).toBeVisible()
  // the table and trigger from tasks 1 and 2 are back
  await expect(page.getByRole('complementary', { name: 'Database' })).toContainText('stock_log')
  expect(lesson.tasks.length).toBeGreaterThan(2)
})
