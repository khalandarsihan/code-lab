// The Python learning path in Frappe mode against the mock site: the catalogue shows one Python card with three levels, the grade dropdown
// still works, each course page links to the previous and next level, and one task is finished in each of the three courses.
// Run with `npm run test:app`.
import { expect, test } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'

const PASSWORD = process.env.MOCK_PASSWORD
const dir = new URL('../src/lessons/', import.meta.url)
const lesson = (id) => readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))).find((l) => l.id === id)

test.beforeEach(async ({ request }) => {
  await request.post('/__mock/reset')
})

async function signIn(page) {
  await page.goto('about:blank')
  await page.goto('/codelab#/login')
  await page.getByLabel('Email or username').fill('student1@codelab.test')
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/#\/home$/)
}

/** Task 1 of a lesson: the starter does not pass, then the canonical solution does. */
async function finishFirstTask(page, lessonId) {
  const l = lesson(lessonId)
  await page.goto(`/codelab#/course/${l.course}/lesson/${lessonId}`)
  await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-fail')).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Show solution' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
  await page.getByRole('button', { name: /^Put this in my/ }).click()
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 60_000 })
  if (lessonId !== 'py-print-strings') await page.screenshot({ path: new URL(`../../docs/screenshots/${lessonId}-task1.png`, import.meta.url).pathname })
}

test('one Python card opens a path page with the three levels as course cards; the grade dropdown still filters', async ({ page }) => {
  await signIn(page)
  await page.goto('/codelab#/courses')
  const python = page.locator('.catalogue .course-grid > article[data-path="python"]')
  await expect(python).toHaveCount(1)
  await expect(python).toContainText('Grades 6-12')
  await page.getByLabel('Grade').selectOption('9')
  await expect(python).toContainText('Grades 8-10')
  await page.getByLabel('Grade').selectOption('12')
  await expect(python).toContainText('Grades 10-12')
  await page.getByLabel('Grade').selectOption('')
  await page.screenshot({ path: new URL('../../docs/screenshots/python-path-catalogue.png', import.meta.url).pathname })
  await python.getByRole('link', { name: /^Python/ }).click()
  await expect(page).toHaveURL(/#\/path\/python$/)
  await expect(page.getByRole('heading', { name: 'Python', level: 1 })).toBeVisible()
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(0)).toContainText('Python Basics')
  await expect(cards.nth(1)).toContainText('Python Intermediate')
  await expect(cards.nth(2)).toContainText('Python Advanced')
  await page.screenshot({ path: new URL('../../docs/screenshots/python-path-page.png', import.meta.url).pathname, fullPage: true })
  await cards.nth(1).getByRole('link').first().click()
  await expect(page).toHaveURL(/#\/course\/python-intermediate$/)
})

test('course pages link to the previous and next level', async ({ page }) => {
  await signIn(page)
  await page.goto('/codelab#/course/python-basics')
  await expect(page.getByRole('link', { name: /Previous level/ })).toHaveCount(0)
  await page.getByRole('link', { name: /Next level: Intermediate/ }).click()
  await expect(page).toHaveURL(/#\/course\/python-intermediate$/)
  await expect(page.getByText(/Recommended first: Python Basics/)).toBeVisible()
  await page.screenshot({ path: new URL('../../docs/screenshots/python-path-course.png', import.meta.url).pathname })
  await page.getByRole('link', { name: /Next level: Advanced/ }).click()
  await expect(page).toHaveURL(/#\/course\/python-advanced$/)
  await expect(page.getByRole('link', { name: /Next level/ })).toHaveCount(0)
  await page.getByRole('link', { name: /Previous level: Intermediate/ }).click()
  await expect(page).toHaveURL(/#\/course\/python-intermediate$/)
})

for (const id of ['py-print-strings', 'pyi-functions', 'pya-classes']) {
  test(`${id}: task 1 passes with its solution`, async ({ page }) => {
    await signIn(page)
    await finishFirstTask(page, id)
  })
}
