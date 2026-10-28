// The two web courses in the real app (local mode): open the first lesson of each, put in every task's solution, press Check,
// and expect every test to pass. Also: the starter fails, the checks run in the sandboxed iframe, nothing is fetched from elsewhere.
import { expect, test } from '@playwright/test'

const COURSES = [
  { id: 'wi-semantic-structure', course: 'web-intermediate', title: 'HTML & CSS Intermediate' },
  { id: 'wa-css-grid', course: 'web-advanced', title: 'HTML & CSS Advanced' },
]

for (const c of COURSES) {
  test(`${c.title}: the course page lists its lessons, and the first lesson passes task by task`, async ({ page }) => {
    const errors = []
    const remote = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      const url = new URL(r.url())
      if (!['localhost', '127.0.0.1'].includes(url.hostname) && !url.protocol.startsWith('data') && !url.protocol.startsWith('blob')) remote.push(r.url())
    })

    await page.goto(`/#/course/${c.course}`)
    await expect(page.getByRole('heading', { name: c.title, level: 1 })).toBeVisible()

    await page.goto(`/#/lesson/${c.id}`)
    await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
    await expect(page.locator('iframe[title^="Preview"]')).toBeVisible()

    // the starter must not pass
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-fail')).toBeVisible({ timeout: 30_000 })

    for (let i = 0; ; i++) {
      await expect(page.getByRole('heading', { name: `Task ${i + 1}`, level: 2 })).toBeVisible()
      await page.getByRole('button', { name: 'Show solution' }).click()
      await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
      await page.getByRole('button', { name: /^Put this in my/ }).click()
      await page.getByRole('button', { name: /^▶ Run|^Running/ }).click()
      await expect(page.locator('iframe[title^="Preview"]')).toBeVisible()
      await page.getByRole('button', { name: 'Check my work' }).click()
      await expect(page.locator('.results-pass')).toBeVisible({ timeout: 30_000 })
      await expect(page.locator('.results li.fail')).toHaveCount(0)
      const next = page.getByRole('button', { name: /^Next/ })
      if (await next.isDisabled().catch(() => true)) break
      await next.click()
    }
    await expect(page.getByText('Lesson complete!')).toBeVisible()
    expect(errors).toEqual([])
    expect(remote).toEqual([])
  })
}
