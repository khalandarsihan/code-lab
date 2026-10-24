// The whole app in Frappe mode (login, roles, courses, labs, teacher home) against the mock site.
// Run with `npm run test:app`. The mock users all share a password made up for each run (MOCK_PASSWORD).
import { test, expect } from '@playwright/test'

const PASSWORD = process.env.MOCK_PASSWORD
const STUDENT = 'student1@codelab.test'
const TEACHER = 'teacher@codelab.test'
const ADMIN = 'admin@codelab.test'

test.beforeEach(async ({ request }) => {
  await request.post('/__mock/reset')
})

async function signIn(page, email, password = PASSWORD) {
  await page.getByLabel('Email or username').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

async function visitLogin(page) {
  await page.goto('about:blank') // a real page load, not just a change of the # part
  await page.goto('/codelab#/login')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
}

test.describe('login', () => {
  test('a guest is sent to the login page, and returned to the page they wanted after signing in', async ({ page }) => {
    await page.goto('/codelab#/teacher')
    await expect(page).toHaveURL(/#\/login\?next=%2Fteacher$/)
    await signIn(page, TEACHER)
    await expect(page).toHaveURL(/#\/teacher$/)

    await page.context().clearCookies()
    await page.goto('/codelab#/lesson/py-loops')
    await expect(page).toHaveURL(/#\/login\?next=%2Flesson%2Fpy-loops$/)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/lesson\/py-loops$/)
    await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
  })

  test('students land on /home, teachers and admins on /teacher; admins get a link to the desk', async ({ page, request }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)

    await page.context().clearCookies()
    await visitLogin(page)
    await signIn(page, TEACHER)
    await expect(page).toHaveURL(/#\/teacher$/)
    await expect(page.getByRole('link', { name: /Frappe desk/ })).toHaveCount(0)

    await page.context().clearCookies()
    await visitLogin(page)
    await signIn(page, ADMIN)
    await expect(page).toHaveURL(/#\/teacher$/)
    await expect(page.getByRole('link', { name: /Frappe desk/ })).toHaveAttribute('href', '/app')
    void request
  })

  test('a student cannot open the teacher area', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await page.goto('/codelab#/teacher')
    await expect(page).toHaveURL(/#\/home$/)
  })

  test('the session survives a reload, and a signed-in visitor never sees the login page', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)
    await page.reload()
    await expect(page).toHaveURL(/#\/home$/)
    await expect(page.getByRole('heading', { name: /Demo Student 1/ })).toBeVisible()
    await page.goto('/codelab#/login')
    await expect(page).toHaveURL(/#\/home$/)
  })

  test('wrong details show a clear error and the form stays usable', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT, 'not-the-password')
    await expect(page.getByRole('alert')).toContainText("That email or password isn't right")
    await expect(page).toHaveURL(/#\/login/)
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)
  })

  test('empty fields are caught before anything is sent', async ({ page }) => {
    let calls = 0
    await page.route('**/api/method/login', (route) => (calls++, route.continue()))
    await visitLogin(page)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Enter your email or username.')).toBeVisible()
    await page.getByLabel('Email or username').fill('ann')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Enter your password.')).toBeVisible()
    expect(calls).toBe(0)
  })

  test('the password can be shown and hidden', async ({ page }) => {
    await visitLogin(page)
    const field = page.getByLabel('Password', { exact: true })
    await field.fill('secret')
    await expect(field).toHaveAttribute('type', 'password')
    await page.getByRole('button', { name: 'Show password' }).click()
    await expect(field).toHaveAttribute('type', 'text')
    await page.getByRole('button', { name: 'Hide password' }).click()
    await expect(field).toHaveAttribute('type', 'password')
  })

  test('the button shows a loading state while signing in', async ({ page }) => {
    await page.route('**/api/method/login', async (route) => {
      await new Promise((r) => setTimeout(r, 700))
      await route.continue()
    })
    await visitLogin(page)
    await page.getByLabel('Email or username').fill(STUDENT)
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Sign in' }).click()
    const busy = page.getByRole('button', { name: 'Signing in…' })
    await expect(busy).toBeDisabled()
    await expect(busy).toHaveAttribute('aria-busy', 'true')
    await expect(page).toHaveURL(/#\/home$/)
  })

  test('offline, a switched-off account and a user without Code Lab access each get their own message', async ({ page }) => {
    await visitLogin(page)
    await page.route('**/api/method/login', (route) => route.abort())
    await signIn(page, STUDENT)
    await expect(page.getByRole('alert')).toContainText("couldn't reach the server")
    await page.unroute('**/api/method/login')

    await signIn(page, 'disabled@codelab.test')
    await expect(page.getByRole('alert')).toContainText('switched off')

    await signIn(page, 'norole@codelab.test')
    await expect(page.getByRole('heading', { name: 'No access yet' })).toBeVisible()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  })

  test('forgot-password goes to Frappe\'s reset page and there is a way back to the home page; there is no sign-up', async ({ page }) => {
    await visitLogin(page)
    await expect(page.getByRole('link', { name: 'Forgot your password?' })).toHaveAttribute('href', '/login#forgot')
    await expect(page.getByRole('link', { name: /Back to the home page/ })).toHaveAttribute('href', '/')
    await expect(page.getByText(/sign up/i).first()).toBeVisible() // the sentence that says there is nothing to sign up for
    await expect(page.getByRole('link', { name: /sign up|register|create account/i })).toHaveCount(0)
  })

  test('the username part of the email works too', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, 'student1')
    await expect(page).toHaveURL(/#\/home$/)
  })
})

test.describe('logging out', () => {
  test('clears the session and returns to the login page', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/#\/login/)
    const res = await page.request.get('/api/method/codelab.api.get_session')
    expect(res.status()).toBe(401)
    await page.goto('/codelab#/home')
    await expect(page).toHaveURL(/#\/login\?next=%2Fhome$/)
  })

  test('a session that ends in the middle of the work shows the login page again', async ({ page, request }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)
    await request.post('/__mock/reset') // the server forgets everybody
    await page.goto('/codelab#/lesson/py-print-strings')
    await expect(page).toHaveURL(/#\/login\?next=/)
  })
})
