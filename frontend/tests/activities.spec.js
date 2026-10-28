// Activities in the local demo: every activity lesson passes with its solution (through the page's own "Show solution"),
// and one task of each type is solved the way a student would, with real clicks and keys.
import { expect, test } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { solveTask } from './helpers/solveTask.js'

const dir = join(import.meta.dirname, '..', 'src', 'lessons')
const lessons = readdirSync(dir).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
const activityLessons = lessons.filter((l) => l.tasks.some((t) => t.type && t.type !== 'code') && l.runtime === 'activity') // code lessons with quiz tasks mixed in: tests/sql-courses.spec.js

for (const lesson of activityLessons) {
  test(`activities: ${lesson.track}: "${lesson.title}" - every task passes with its solution`, async ({ page }) => {
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`/#/lesson/${lesson.id}`)
    await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
    for (let i = 0; i < lesson.tasks.length; i++) {
      await expect(page.getByRole('heading', { name: `Task ${i + 1}`, level: 2 })).toBeVisible()
      await expect(page.locator('.task-workspace')).toBeVisible()
      // nothing is solved before the student does something
      await page.getByRole('button', { name: 'Check my work' }).click()
      await expect(page.locator('.results-fail')).toBeVisible()
      await page.getByRole('button', { name: 'Show solution' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
      await expect(page.locator('.task-answer-view').last()).toBeVisible()
      await page.getByRole('button', { name: 'Show it in the activity' }).click()
      await page.getByRole('button', { name: 'Check my work' }).click()
      await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
      if (i < lesson.tasks.length - 1) await page.getByRole('button', { name: /^Next/ }).click()
    }
    await expect(page.getByText('Lesson complete!')).toBeVisible()
    expect(errors).toEqual([])
  })
}

// One task of each type, solved with real interaction. The first task of each type in any lesson is used.
const firstOfType = new Map()
for (const lesson of activityLessons) {
  lesson.tasks.forEach((task, index) => {
    const key = task.type === 'sort' ? `sort-${task.spec.buckets ? 'buckets' : 'order'}` : task.type
    // challenge tasks come last: their reference programs are long, and typing them through the page is slow
    const rank = task.spec?.challenge ? 1 : 0
    if (task.type && task.type !== 'code' && (!firstOfType.has(key) || (firstOfType.get(key).rank > rank))) firstOfType.set(key, { lesson, task, index, rank })
  })
}

for (const [key, { lesson, task, index }] of firstOfType) {
  test(`activities: a ${key} task is solved by clicking and typing, and Check says so`, async ({ page }) => {
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`/#/lesson/${lesson.id}`)
    // go to the task: earlier tasks are passed first by loading their solutions
    for (let i = 0; i < index; i++) {
      await page.getByRole('button', { name: 'Show solution' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
      await page.getByRole('button', { name: 'Show it in the activity' }).click()
      await page.getByRole('button', { name: 'Check my work' }).click()
      await expect(page.locator('.results-pass')).toBeVisible()
      await page.getByRole('button', { name: /^Next/ }).click()
    }
    await expect(page.getByRole('heading', { name: `Task ${index + 1}`, level: 2 })).toBeVisible()
    await solveTask(page, task.type, task.spec, task.solution)
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
    expect(errors).toEqual([])
  })
}

test('activities: the courses page lists the new course and it opens', async ({ page }) => {
  await page.goto('/#/courses')
  await expect(page.getByRole('heading', { name: 'Grades 4-6' })).toBeVisible()
  await page.getByRole('link', { name: /Computer Basics and Digital Literacy/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Computer Basics and Digital Literacy', level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: /Parts of a computer/ })).toHaveCount(1)
})
