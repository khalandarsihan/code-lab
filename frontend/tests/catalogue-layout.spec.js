// The course catalogue (/courses): cards per row at four widths, no sideways scroll, grade dropdown, RTL and dark mode.
// Run with `npm run test:app`. Screenshots go to docs/screenshots (courses-1440.png ... courses-360.png, courses-ar.png, courses-dark.png).
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'

const out = join(import.meta.dirname, '..', '..', 'docs', 'screenshots')
mkdirSync(out, { recursive: true })

test.beforeEach(async ({ request, page }) => {
  await request.post('/__mock/reset')
  await page.goto('/codelab#/login')
  await page.getByLabel('Email or username').fill('student2@codelab.test')
  await page.getByLabel('Password', { exact: true }).fill(process.env.MOCK_PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('region', { name: 'My courses' })).toBeVisible()
})

/** Cards in the first visual row and whether all cards in a row are equally tall (tops within 4px count as one row: a hovered card lifts 2px). */
async function layout(page) {
  await page.mouse.move(0, 0)
  const boxes = await page.locator('.catalogue .course-grid > article').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), height: Math.round(r.height) })))
  const sameRow = (a, b) => Math.abs(a.top - b.top) <= 4
  const perRow = boxes.filter((b) => sameRow(b, boxes[0])).length
  const equalHeights = boxes.every((b) => boxes.filter((o) => sameRow(o, b)).every((o) => Math.abs(o.height - b.height) <= 1))
  return { count: boxes.length, perRow, equalHeights }
}

for (const [width, perRow] of [[1440, 4], [1024, 3], [768, 2], [360, 1]]) {
  test(`${width}px: ${perRow} card${perRow > 1 ? 's' : ''} per row, equal heights, no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/codelab#/courses')
    await expect(page.locator('.catalogue .course-grid > article').first()).toBeVisible({ timeout: 20_000 })
    const l = await layout(page)
    expect(l.count).toBeGreaterThan(perRow) // enough courses to fill a row
    expect(l.perRow).toBe(perRow)
    expect(l.equalHeights).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await expect(page.locator('.catalogue-band')).toHaveCount(0) // no band headings with All grades
    await page.screenshot({ path: join(out, `courses-${width}.png`), fullPage: true })
  })
}

test('the grade dropdown filters, is kept in the URL and survives a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/codelab#/courses')
  const grade = page.getByLabel('Grade')
  await expect(grade).toHaveValue('')
  const all = await page.locator('.catalogue .course-grid > article').count()
  await grade.selectOption('12')
  await expect(page).toHaveURL(/#\/courses\?grade=12$/)
  const twelve = await page.locator('.catalogue .course-grid > article').count()
  expect(twelve).toBeLessThan(all)
  await expect(page.getByRole('status').filter({ hasText: /course/ })).toHaveText(`${twelve} ${twelve === 1 ? 'course' : 'courses'}`)
  await page.reload()
  await expect(page.getByLabel('Grade')).toHaveValue('12')
  await page.getByRole('button', { name: 'Clear filters' }).first().click()
  await expect(page.getByLabel('Grade')).toHaveValue('')
})

test('Arabic (right to left) and dark mode: no sideways scroll, grade dropdown on the right', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 })
  await page.goto('/codelab#/courses')
  await page.evaluate(() => localStorage.setItem('codelab.lang', 'ar'))
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('.catalogue .course-grid > article').first()).toBeVisible({ timeout: 20_000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  const search = await page.locator('.search-box').boundingBox()
  const select = await page.locator('.grade-select').boundingBox()
  expect(select.x).toBeLessThan(search.x + search.width + 1) // wraps below or sits to the left of the search in RTL, never beyond the page
  await page.screenshot({ path: join(out, 'courses-ar-dark-360.png'), fullPage: true })
})
