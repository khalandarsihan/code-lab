// End-to-end test against a running Frappe site (not part of CI: it needs a bench with the app
// installed, lessons imported and a student account). Skipped unless these are set:
//   CODELAB_URL=http://localhost:8000  CODELAB_SITE=mysite.localhost (Host header, optional)
//   CODELAB_STUDENT=student1@codelab.test  CODELAB_STUDENT_PASSWORD=...
// and the front end must have been built with `npm run build:frappe`.
import { test, expect } from '@playwright/test'

const URL = process.env.CODELAB_URL
const USER = process.env.CODELAB_STUDENT
const PASSWORD = process.env.CODELAB_STUDENT_PASSWORD
const SITE = process.env.CODELAB_SITE
const LESSON = 'py-print-strings'

test.skip(!URL || !USER || !PASSWORD, 'set CODELAB_URL, CODELAB_STUDENT and CODELAB_STUDENT_PASSWORD')
test.use({ baseURL: URL, extraHTTPHeaders: SITE ? { 'X-Frappe-Site-Name': SITE } : {} })
test.describe.configure({ mode: 'serial' })

const api = async (request, method) => (await (await request.get(`/api/method/codelab.api.${method}`)).json()).message

test('logged out visitors are sent to the app\'s own login page', async ({ page }) => {
  await page.goto('/codelab')
  await expect(page).toHaveURL(/\/codelab#\/login/)
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
})

test('signing in through the login page lands on the student home', async ({ page }) => {
  await page.goto('/codelab#/login')
  await page.getByLabel('Email or username').fill(USER)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/#\/home$/)
})

test.describe('as a student', () => {
  test.beforeEach(async ({ page }) => {
    const res = await page.request.post('/api/method/login', { data: { usr: USER, pwd: PASSWORD } })
    expect(res.ok()).toBeTruthy()
  })

  test('account menu, no solutions on the wire, every Check is saved, solution after a Check', async ({ page, request }) => {
    const lessonBodies = []
    page.on('response', async (r) => {
      if (r.url().includes('codelab.api.get_lesson') || r.url().includes('codelab.api.list_lessons')) lessonBodies.push(await r.text())
    })

    await page.goto(`/codelab#/lesson/${LESSON}`)
    await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
    await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible()
    expect(lessonBodies.join('')).not.toContain('"solution"')

    // Show solution before any Check: refused with a friendly message.
    await page.getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'press Check at least once' })).toBeVisible()
    await expect(page.locator('.solution')).toHaveCount(0)

    const before = Object.values((await api(page.request, 'get_my_progress'))[LESSON]?.tasks ?? {}).reduce((n, t) => n + t.attempts, 0)

    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-fail')).toBeVisible({ timeout: 90_000 })
    await expect(page.locator('.save-note')).toHaveText('✓ Saved')
    const after = Object.values((await api(page.request, 'get_my_progress'))[LESSON].tasks).reduce((n, t) => n + t.attempts, 0)
    expect(after).toBe(before + 1)

    // Now the solution is available, and it comes from reveal_solution.
    await page.getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
    await expect(page.locator('.solution pre')).toBeVisible()
    await page.getByRole('button', { name: /^Put this in my/ }).click()
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-pass')).toBeVisible({ timeout: 90_000 })
    await expect(page.locator('.save-note')).toHaveText('✓ Saved')

    const progress = (await api(page.request, 'get_my_progress'))[LESSON].tasks
    const first = Object.values(progress).find((t) => t.status === 'Completed')
    expect(first.solution_viewed).toBe(true)
    expect(first.attempts).toBeGreaterThanOrEqual(2)
  })

  test('a Check made offline is kept and saved once when the connection returns', async ({ page, context }) => {
    await page.goto(`/codelab#/lesson/${LESSON}`)
    await expect(page.getByRole('heading', { level: 2, name: /^Task \d/ })).toBeVisible()
    const count = async () => Object.values((await api(page.request, 'get_my_progress'))[LESSON]?.tasks ?? {}).reduce((n, t) => n + t.attempts, 0)
    const before = await count()

    await page.getByRole('button', { name: 'Check my work' }).click() // warms up Python while online
    await expect(page.locator('.save-note')).toHaveText('✓ Saved', { timeout: 90_000 })

    await context.setOffline(true)
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.save-note')).toContainText('Not saved yet')
    const queued = await page.evaluate(() => JSON.parse(localStorage.getItem('codelab.attemptQueue.v1')).length)
    expect(queued).toBe(1)

    await context.setOffline(false)
    await expect(page.locator('.save-note')).toHaveText('✓ Saved', { timeout: 30_000 })
    expect(await count()).toBe(before + 2) // the online one and the offline one, each exactly once
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('codelab.attemptQueue.v1')).length)).toBe(0)
  })

  test('logging out returns to the login page', async ({ page }) => {
    await page.goto(`/codelab#/lesson/${LESSON}`)
    await page.getByRole('button', { name: /Account menu/ }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/#\/login/)
    const res = await page.request.get('/api/method/codelab.api.get_tracks')
    expect(res.status()).toBe(401)
  })
})
