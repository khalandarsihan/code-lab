// Smoke test: open the first lesson of each track, work through every task by
// loading its solution, press Run and Check, and expect every test to pass.
import { test, expect } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dirname, '..', 'src', 'lessons')
const lessons = readdirSync(dir).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
const firstPerTrack = lessons.filter((l, i) => lessons.findIndex((x) => x.track === l.track) === i)

// Plus the data-changing SQL lesson: it checks that Check replays earlier tasks.
const toTest = [...firstPerTrack, lessons.find((l) => l.id === 'sql-insert-update-delete')].filter(Boolean)

for (const lesson of toTest) {
  test(`${lesson.track}: "${lesson.title}" - every task passes with its solution`, async ({ page }) => {
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`/#/lesson/${lesson.id}`)
    await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()

    // Starter code must not pass yet.
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-fail')).toBeVisible({ timeout: 60_000 })

    for (let i = 0; i < lesson.tasks.length; i++) {
      await expect(page.getByRole('heading', { name: `Task ${i + 1}`, level: 2 })).toBeVisible()
      await page.getByRole('button', { name: 'Show solution' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
      await page.getByRole('button', { name: /^Put this in my/ }).click()

      const run = page.getByRole('button', { name: /^▶ Run|^Running/ })
      await expect(run).toBeEnabled({ timeout: 60_000 }) // Python may still be loading
      await run.click()
      if (lesson.runtime === 'python') {
        await expect(page.getByRole('button', { name: /^▶ Run/ })).toBeEnabled()
        await expect(page.getByRole('region', { name: 'Output' })).not.toContainText('Press Run to see')
      } else if (lesson.runtime === 'sql') {
        await expect(page.getByRole('region', { name: 'Results' })).not.toContainText('Press Run to see')
        await expect(page.locator('.sql-results .console-error')).toHaveCount(0)
      } else {
        await expect(page.locator('iframe[title^="Preview"]')).toBeVisible()
      }

      await page.getByRole('button', { name: 'Check my work' }).click()
      await expect(page.locator('.results-pass')).toBeVisible({ timeout: 30_000 })
      await expect(page.locator('.results li.fail')).toHaveCount(0)

      if (i < lesson.tasks.length - 1) await page.getByRole('button', { name: 'Next →' }).click()
    }
    await expect(page.getByText('Lesson complete!')).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('SQL: the Database panel lists the tables and previews rows, and the lesson database resets', async ({ page }) => {
  await page.goto('/#/lesson/sql-select-columns')
  const panel = page.getByRole('complementary', { name: 'Database' })
  await expect(panel.getByRole('button', { name: /students/ }).first()).toBeVisible({ timeout: 30_000 })
  await panel.getByRole('button', { name: 'Preview the first 5 rows of students' }).click()
  await expect(panel.getByRole('table')).toBeVisible()
  await expect(panel.getByRole('columnheader', { name: 'student_id' })).toBeVisible()
  await page.getByRole('button', { name: 'Reset database' }).click()
  await expect(page.getByText('Database reset')).toBeVisible()
})

test('Next stays locked until the task passes, and the lesson picker lists the course', async ({ page }) => {
  await page.goto('/#/course/python-basics/lesson/py-print-strings')
  await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
  await expect(page.getByRole('button', { name: /Next/ })).toBeDisabled()
  await page.getByRole('button', { name: 'Lessons' }).click()
  const dialog = page.getByRole('dialog', { name: 'Choose a lesson' })
  await expect(dialog.getByRole('heading', { name: 'Python Basics' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: /Loops/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})
