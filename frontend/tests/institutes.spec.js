// Institutes in the browser (Frappe mode, against the mock site): a person with one membership just goes in and sees the institute in the
// header; a person with two sees a switcher, and switching asks the server (the mock checks the membership like the real one does).
import { expect, test } from '@playwright/test'

const PASSWORD = process.env.MOCK_PASSWORD

test.beforeEach(async ({ request }) => {
  await request.post('/__mock/reset')
})

async function signIn(page, email) {
  await page.goto('about:blank')
  await page.goto('/codelab#/login')
  await page.getByLabel('Email or username').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('one membership: straight in, the institute and role are shown, and there is nothing to switch', async ({ page }) => {
  await signIn(page, 'teacher@codelab.test')
  await expect(page).toHaveURL(/#\/teacher$/)
  const chip = page.getByTestId('institute-chip')
  await expect(chip).toContainText('Default Institute')
  await expect(chip).toContainText('Teacher')
  await expect(page.getByTestId('institute-switcher')).toHaveCount(0)
})

test('a student sees no other institutes and no switcher', async ({ page }) => {
  await signIn(page, 'student1@codelab.test')
  await expect(page).toHaveURL(/#\/home$/)
  await expect(page.getByTestId('institute-chip')).toContainText('Student')
  await expect(page.getByTestId('institute-switcher')).toHaveCount(0)
})

test('two memberships: a switcher with the role in each; switching changes the role, the classes and the pages', async ({ page }) => {
  await signIn(page, 'dual@codelab.test')
  await expect(page).toHaveURL(/#\/teacher$/) // School A first (by name), as a teacher
  const switcher = page.getByTestId('institute-switcher')
  await expect(switcher).toContainText('School A')
  await expect(switcher).toContainText('Teacher')
  await expect(page.getByRole('heading', { name: 'School A Class 6' })).toBeVisible()

  await switcher.click()
  await expect(page.getByTestId('institute-option-SCHOOL-A')).toContainText('Teacher')
  await expect(page.getByTestId('institute-option-SCHOOL-B')).toContainText('Student')
  await page.getByTestId('institute-option-SCHOOL-B').click()

  await expect(page).toHaveURL(/#\/home$/) // a student there: the student home, no teacher pages
  await expect(page.getByTestId('institute-switcher')).toContainText('School B')
  await expect(page.getByTestId('institute-switcher')).toContainText('Student')
  await expect(page.getByRole('link', { name: 'Teacher', exact: true })).toHaveCount(0)
  await page.goto('/codelab#/teacher')
  await expect(page).not.toHaveURL(/#\/teacher$/) // the teacher area is closed in this institute

  // the choice is kept on the server: a reload stays in School B, and switching back restores the teacher view
  await page.reload()
  await expect(page.getByTestId('institute-switcher')).toContainText('School B')
  await page.getByTestId('institute-switcher').click()
  await page.getByTestId('institute-option-SCHOOL-A').click()
  await expect(page).toHaveURL(/#\/teacher$/)
  await expect(page.getByRole('heading', { name: 'School A Class 6' })).toBeVisible()
})

test('the server refuses an institute the person is not in', async ({ page }) => {
  await signIn(page, 'student1@codelab.test')
  await expect(page).toHaveURL(/#\/home$/)
  const status = await page.evaluate(async () => {
    const info = await (await fetch('/api/method/codelab.api.get_session_info')).json()
    const res = await fetch('/api/method/codelab.api.switch_institute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': info.message.csrf_token },
      body: JSON.stringify({ institute: 'SCHOOL-B' }),
    })
    return res.status
  })
  expect(status).toBe(404)
})

test('on a phone the institute is the first thing in the user menu, and the page does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await signIn(page, 'dual@codelab.test')
  await expect(page).toHaveURL(/#\/teacher$/)
  await expect(page.getByTestId('institute-switcher')).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.getByRole('button', { name: /Account menu/ }).click()
  await expect(page.getByTestId('institute-menu-option-SCHOOL-A')).toContainText('Teacher')
  await page.getByTestId('institute-menu-option-SCHOOL-B').click()
  await expect(page).toHaveURL(/#\/home$/)
})
