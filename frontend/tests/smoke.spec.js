// Smoke test: open the first lesson of each track, work through every task by
// loading its solution, press Run and Check, and expect every test to pass.
import { test, expect } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(import.meta.dirname, '..', 'src', 'lessons')
const lessons = readdirSync(dir).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
const firstPerTrack = lessons.filter((l, i) => lessons.findIndex((x) => x.track === l.track) === i)

for (const lesson of firstPerTrack) {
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

      const run = page.getByRole('button', { name: /Run/ })
      await expect(run).toBeEnabled({ timeout: 60_000 }) // Python may still be loading
      await run.click()
      if (lesson.runtime === 'python') {
        await expect(page.getByRole('button', { name: /Run/ })).toBeEnabled()
        await expect(page.getByRole('region', { name: 'Output' })).not.toContainText('Press Run to see')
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

test('Next stays locked until the task passes, and the lesson picker lists both tracks', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
  await expect(page.getByRole('button', { name: /Next/ })).toBeDisabled()
  await page.getByRole('button', { name: 'Lessons' }).click()
  const dialog = page.getByRole('dialog', { name: 'Choose a lesson' })
  await expect(dialog.getByRole('heading', { name: 'Python' })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'HTML/CSS' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})
