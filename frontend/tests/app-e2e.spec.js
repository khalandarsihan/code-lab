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
    await page.goto('about:blank') // a real page load
    await page.goto('/codelab#/lesson/py-loops')
    await expect(page).toHaveURL(/#\/login\?next=%2Flesson%2Fpy-loops$/)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/course\/python-basics\/lesson\/py-loops$/) // the old address, redirected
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
    await expect(page.getByRole('heading', { name: 'Welcome back, Demo!' })).toBeVisible()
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
    await page.getByRole('button', { name: /Account menu/ }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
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

// ---- the student's way through the app ----------------------------------------------------------------------
async function passFirstTask(page) {
  await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
  await page.getByRole('button', { name: 'Check my work' }).click() // the starter does not pass; this also unlocks "Show solution"
  await expect(page.locator('.results-fail')).toBeVisible({ timeout: 90_000 })
  await page.getByRole('button', { name: 'Show solution' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
  await page.getByRole('button', { name: /^Put this in my/ }).click()
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 90_000 })
  await expect(page.locator('.save-note')).toHaveText('✓ Saved')
}

test.describe('student journey', () => {
  test('home, course, lesson, pass a task, and the home page shows the progress', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)

    // a new student is invited to start
    await expect(page.getByRole('heading', { name: 'Welcome back, Demo!' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Start your first course' })).toBeVisible()
    await expect(page.getByText('The courses you start will show up here')).toBeVisible()
    await expect(page.getByText('No results yet')).toBeVisible()
    await expect(page.getByText('No tests scheduled')).toBeVisible()

    // the catalogue is one grid with a grade dropdown, not grouped by grade band
    const browse = page.getByRole('region', { name: 'Browse all courses' })
    await expect(browse.getByLabel('Grade')).toHaveValue('')
    await expect(browse.getByRole('region', { name: 'Grades 6-8' })).toHaveCount(0)

    // open the course
    await browse.getByRole('link', { name: /^Python/ }).click() // the Python learning path: one card, then its levels
    await expect(page).toHaveURL(/#\/path\/python$/)
    await page.getByRole('article').filter({ hasText: 'Python Basics' }).getByRole('link').first().click()
    await expect(page).toHaveURL(/#\/course\/python-basics$/)
    await expect(page.getByRole('heading', { name: 'Python Basics', level: 1 })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Courses')
    await expect(page.getByText('0 of 12 tasks done')).toBeVisible()
    const lessons = page.getByRole('list').filter({ has: page.getByRole('link', { name: /Print and strings/ }) })
    await expect(lessons.getByRole('listitem')).toHaveCount(3)

    // open the first lesson from the course page
    await page.getByRole('link', { name: 'Start the course' }).click()
    await expect(page).toHaveURL(/#\/course\/python-basics\/lesson\/py-print-strings$/)
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumbs).toContainText('Home')
    await expect(crumbs).toContainText('Python Basics')
    await expect(crumbs).toContainText('Print and strings')
    await expect(page.getByRole('link', { name: /Previous lesson/ })).toHaveCount(0) // it is the first lesson
    await expect(page.getByRole('link', { name: /Next lesson/ })).toHaveAttribute('href', /#\/course\/python-basics\/lesson\/py-variables-input$/)

    await passFirstTask(page)

    // back to the course, then home: the progress is there
    await page.getByRole('link', { name: 'Back to course' }).click()
    await expect(page).toHaveURL(/#\/course\/python-basics$/)
    await expect(page.getByText('1 of 12 tasks done')).toBeVisible()
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
    await expect(page.locator('.continue-label')).toHaveText('Continue learning')
    await expect(page.getByRole('heading', { name: 'Print and strings', level: 2 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Continue learning' })).toHaveAttribute('href', /#\/course\/python-basics\/lesson\/py-print-strings$/)
    const mine = page.getByRole('region', { name: 'My courses' })
    await expect(mine.getByText('1 of 12 tasks')).toBeVisible()
    await expect(mine.getByRole('img', { name: /Python Basics: 8% complete/ })).toBeVisible()
    await expect(page.getByText('tasks completed')).toBeVisible()
    await expect(page.locator('.stat-value').nth(1)).toHaveText('1')
    await expect(page.getByRole('region', { name: 'Recent results' }).getByText(/Passed · 100%/)).toBeVisible()
    await expect(page.getByText('2 checks in the last 7 days')).toBeVisible()
  })

  test('the old /lesson/:id address redirects to the course route', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)
    await page.goto('/codelab#/lesson/sql-where')
    await expect(page).toHaveURL(/#\/course\/sql-fundamentals\/lesson\/sql-where$/)
    await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
  })

  test('a lesson under the wrong course is moved to its own course', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)
    await page.goto('/codelab#/course/python-basics/lesson/sql-where')
    await expect(page).toHaveURL(/#\/course\/sql-fundamentals\/lesson\/sql-where$/)
  })

  test('catalogue search and category chips, with an empty state', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Courses' }).click()
    await expect(page).toHaveURL(/#\/courses$/)
    const cards = page.getByRole('article')
    await expect(cards).toHaveCount(12)
    await expect(page.getByLabel('Grade')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'courses' })).toHaveText('12 courses')
    await page.getByRole('button', { name: /^Computer Basics/ }).click()
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText('Computer Basics and Digital Literacy')
    await page.getByRole('button', { name: 'All', exact: true }).click()
    await page.getByRole('button', { name: /^Robotics/ }).click() // the six robotics courses share a category
    await expect(cards).toHaveCount(6)
    await expect(cards.first()).toContainText('Robot Grid World')
    for (const title of ['Circuits and Electronics Basics', 'Robot Navigation: Sensors and Control', 'Robot Challenges', 'Robotics and Society', 'Smart Systems and Automation']) await expect(cards.filter({ hasText: title })).toHaveCount(1)
    await page.getByRole('button', { name: 'All', exact: true }).click()
    await page.getByRole('button', { name: /^Databases/ }).click()
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText('SQL Fundamentals')
    await page.getByRole('button', { name: 'All', exact: true }).click()
    await page.getByRole('searchbox', { name: 'Search courses' }).fill('page')
    await expect(cards).toHaveCount(1) // the Web design path card (three HTML & CSS levels) is one card
    await expect(cards.first()).toContainText('Web design')
    await page.getByRole('searchbox', { name: 'Search courses' }).fill('zzzz')
    await expect(page.getByRole('heading', { name: 'No courses match' })).toBeVisible()
    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(cards).toHaveCount(12)
  })

  test('an unknown course shows a friendly page, and a failed load can be retried', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)
    await page.goto('/codelab#/course/no-such-course')
    await expect(page.getByRole('heading', { name: "We can't find that course" })).toBeVisible()

    let fail = true
    await page.route('**/codelab.api.get_home*', (route) => (fail ? route.fulfill({ status: 500, json: { exc_type: 'ServerError' } }) : route.continue()))
    await page.goto('/codelab#/home')
    await expect(page.getByText(/The server had a problem/)).toBeVisible()
    fail = false
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('heading', { name: 'Start your first course' })).toBeVisible()
  })

  test('the user menu shows the profile and signs out', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)
    await page.getByRole('button', { name: /Account menu/ }).click()
    await page.getByRole('menuitem', { name: 'Profile' }).click()
    const dialog = page.getByRole('dialog', { name: 'Your profile' })
    await expect(dialog).toContainText('Demo Student 1')
    await expect(dialog).toContainText(STUDENT)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await page.getByRole('button', { name: /Account menu/ }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/#\/login/)
  })
})

// ---- rewards, themes and sound ----------------------------------------------------------------------------------
test.describe('rewards, themes and sound', () => {
  async function menu(page) {
    const list = page.getByRole('menu', { name: 'Account' })
    if (!(await list.isVisible())) await page.getByRole('button', { name: /Account menu/ }).click() // choosing a theme leaves the menu open
    return list
  }

  test('passing a task celebrates (stars and a first badge), and the home page keeps the stars, level and badges', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await page.goto('/codelab#/course/python-basics/lesson/py-print-strings')
    await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible({ timeout: 30_000 })
    await passFirstTask(page) // the solution was shown, so the task is worth 1 star
    const note = page.getByRole('status').filter({ hasText: 'New badge: First step' })
    await expect(note).toContainText('You earned 1 star')
    await page.getByRole('button', { name: 'Dismiss' }).last().click()
    await expect(note).toBeHidden()

    await page.getByRole('link', { name: 'Back to course' }).click()
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click()
    const rewards = page.getByRole('region', { name: 'Your rewards' })
    await expect(rewards.locator('.rw-level')).toHaveText('Level 1: Spark')
    await expect(rewards.getByRole('listitem').filter({ hasText: 'First step' })).toContainText('Earned')
    await expect(rewards.getByRole('listitem').filter({ hasText: 'Fifty tasks' })).toContainText('Not earned yet')
    await expect(page.getByRole('link', { name: /1 star.*Lv 1/ })).toBeVisible() // the chip in the top bar
  })

  test('dark mode: chosen from the user menu, kept after a reload and for that user only; the sign-in page follows the device', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    const html = page.locator('html')
    await expect(html).toHaveAttribute('data-theme', 'light')
    await (await menu(page)).getByRole('menuitemradio', { name: /Dark/ }).click()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(14, 17, 32)')
    await page.reload()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await (await menu(page)).getByRole('menuitemradio', { name: /Light/ }).click()
    await expect(html).toHaveAttribute('data-theme', 'light')
    await (await menu(page)).getByRole('menuitemradio', { name: /Dark/ }).click()
    await (await menu(page)).getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/#\/login/)
    await expect(html).toHaveAttribute('data-theme', 'dark') // the device remembers the last theme for the sign-in page
    await page.getByRole('button', { name: 'Dark mode' }).click() // the button on the sign-in page switches it back
    await expect(html).toHaveAttribute('data-theme', 'light')
  })

  test('a system preference for dark is followed until the person chooses; reduced motion is honoured', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'dark', reducedMotion: 'reduce' })
    const page = await context.newPage()
    await visitLogin(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced')
    await context.close()
  })

  test('sound is off until the student turns it on, and "Reduce motion" can be switched on', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    let items = await menu(page)
    await expect(items.getByRole('menuitemcheckbox', { name: /Sound effects: Off/ })).toHaveAttribute('aria-checked', 'false')
    await items.getByRole('menuitemcheckbox', { name: /Sound effects/ }).click()
    items = await menu(page)
    await expect(items.getByRole('menuitemcheckbox', { name: /Sound effects: On/ })).toHaveAttribute('aria-checked', 'true')
    await items.getByRole('menuitemcheckbox', { name: /Reduce motion/ }).click()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced')
    await expect(await menu(page)).toContainText('Reduce motion: On')
  })

  test('a teacher can switch rewards and sound off for a class, and the students of that class see neither', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, TEACHER)
    const options = page.getByRole('group', { name: 'Rewards and sound' }).first()
    await options.getByRole('checkbox', { name: /Show stars, badges and levels/ }).uncheck()
    await expect(options.getByRole('status')).toHaveText('Saved.')
    await options.getByRole('checkbox', { name: /Allow sound effects/ }).uncheck()
    await expect(options.getByRole('status')).toHaveText('Saved.')
    await (await menu(page)).getByRole('menuitem', { name: 'Sign out' }).click()

    await signIn(page, STUDENT)
    await expect(page.getByRole('heading', { name: 'Welcome back, Demo!' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Your rewards' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /level \d/ })).toHaveCount(0)
    const items = await menu(page)
    await expect(items.getByRole('menuitemcheckbox', { name: /Sound effects/ })).toHaveCount(0)
    await expect(items.getByRole('menuitemcheckbox', { name: /Reduce motion/ })).toBeVisible()

    const api = await page.request.get('/api/method/codelab.api.get_rewards')
    expect((await api.json()).message).toEqual({ enabled: false, sound_allowed: false }) // not even the numbers are sent
  })
})

// ---- teacher ---------------------------------------------------------------------------------------------------
test.describe('teacher home', () => {
  async function asTeacher(page, email = TEACHER) {
    await visitLogin(page)
    await signIn(page, email)
    await expect(page).toHaveURL(/#\/teacher$/)
  }

  test('class card and a table of students with completion per course and last active', async ({ page }) => {
    await asTeacher(page)
    await expect(page.getByRole('heading', { name: 'Hello, Demo Teacher' })).toBeVisible()
    const section = page.getByRole('region', { name: 'Demo Class 7A' })
    await expect(section).toContainText('Grade 7')
    await expect(section).toContainText('5 students')
    await expect(section.getByRole('img', { name: /Demo Class 7A: \d+% of all tasks completed/ })).toBeVisible()
    const table = section.getByRole('table', { name: 'Students of Demo Class 7A' })
    await expect(table.getByRole('columnheader', { name: 'Python Basics' })).toBeVisible()
    await expect(table.getByRole('columnheader', { name: 'Last active' })).toBeVisible()
    await expect(table.getByRole('row')).toHaveCount(6) // header + 5 students
    const kabir = table.getByRole('row', { name: /Kabir Shah/ })
    await expect(kabir.getByRole('progressbar', { name: /Kabir Shah, Python Basics: 100%/ })).toBeVisible()
    await expect(table.getByRole('row', { name: /Demo Student 1/ })).toContainText('Never')
    await expect(page.getByRole('link', { name: /Frappe desk/ })).toHaveCount(0)
  })

  test('search and sort', async ({ page }) => {
    await asTeacher(page)
    const table = page.getByRole('table')
    await page.getByRole('searchbox', { name: 'Search students' }).fill('ravi')
    await expect(table.getByRole('row')).toHaveCount(2)
    await page.getByRole('searchbox', { name: 'Search students' }).fill('zzz')
    await expect(page.getByText('No students match your search')).toBeVisible()
    await page.getByRole('searchbox', { name: 'Search students' }).fill('')
    const names = async () => (await table.locator('tbody .student-link > span:last-child').allInnerTexts()).map((t) => t.trim())
    expect((await names())[0]).toBe('Asha Verma')
    await page.getByLabel('Sort by').selectOption('completion')
    expect((await names())[0]).toBe('Kabir Shah') // the student who did most
    await page.getByLabel('Sort by').selectOption('active')
    expect((await names()).at(-1)).toBe('Demo Student 1') // never active: last
  })

  test('a student opens in a read-only panel with attempts, and the code of one attempt on request', async ({ page }) => {
    await asTeacher(page)
    await page.getByRole('button', { name: 'Ravi Kumar' }).click()
    const panel = page.getByRole('dialog', { name: 'Ravi Kumar' })
    await expect(panel).toContainText('student3@codelab.test')
    await expect(panel.getByRole('tab', { name: 'Recent attempts' })).toHaveAttribute('aria-selected', 'true')
    await expect(panel.getByRole('listitem').first()).toContainText('Task')
    await panel.getByRole('button', { name: /View code/ }).first().click()
    const code = page.getByRole('dialog', { name: /task/ })
    await expect(code.getByText(/read-only copy/)).toBeVisible()
    await expect(code.getByLabel('Python code, read only')).toContainText("print('hello')")
    await expect(code.locator('textarea, [contenteditable="true"]')).toHaveCount(0)
    await code.getByRole('button', { name: 'Close', exact: true }).last().click()
    await panel.getByRole('tab', { name: 'By course' }).click()
    await expect(panel.getByRole('progressbar', { name: /Python Basics/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
  })

  test('a teacher with no classes sees an empty state', async ({ page }) => {
    await page.route('**/codelab.api.get_my_classes*', (route) => route.fulfill({ json: { message: [] } }))
    await asTeacher(page)
    await expect(page.getByRole('heading', { name: 'You have no classes yet' })).toBeVisible()
  })

  test('teachers cannot see another teacher\'s class through the API', async ({ page }) => {
    await asTeacher(page)
    const res = await page.request.get('/api/method/codelab.api.get_class_overview?class_name=CLASS-00002')
    expect(res.status()).toBe(404)
    const mine = await page.request.get('/api/method/codelab.api.get_my_classes')
    expect((await mine.json()).message.map((c) => c.name)).toEqual(['CLASS-00001'])
  })

  test('students get no teacher data from the API', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await expect(page).toHaveURL(/#\/home$/)
    for (const method of ['get_my_classes', 'get_class_overview?class_name=CLASS-00001']) {
      expect((await page.request.get(`/api/method/codelab.api.${method}`)).status()).toBe(403)
    }
  })
})

// ---- activities and the two literacy courses, in Frappe mode (the mock site checks answers like check_task does) ------------
test.describe('activities in Frappe mode', () => {
  test('the page is sent the public spec only, Check is answered by the server, and reasons come back for what was marked', async ({ page }) => {
    const bodies = []
    page.on('response', async (res) => {
      if (/codelab\.api\.(get_lesson|check_task|get_course)/.test(res.url())) bodies.push({ url: res.url(), text: await res.text().catch(() => '') })
    })
    await visitLogin(page)
    await signIn(page, STUDENT)
    await page.goto('/codelab#/course/cyber-safety/lesson/cs-02-spot-the-phishing')
    await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
    await expect(page.getByText('Pretend example - not real')).toBeVisible()

    // Nothing in the lesson response gives away an answer: no reasons, no flags, no solution.
    const lesson = bodies.find((b) => b.url.includes('get_lesson'))
    expect(lesson.text).toContain('Zorbit Pay Security')
    for (const secret of ['"suspicious":', 'The link goes to a lookalike address', 'A tight deadline is an urgency trick', '"solution"', 'Nobody honest']) expect(lesson.text).not.toContain(secret)

    // Mark one warning sign and press Check: the server explains THAT one only.
    await page.getByRole('button', { name: /Zorbit Pay Security/ }).click()
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.getByText(/The sender's address adds extra words/)).toBeVisible()
    await expect(page.getByText(/A tight deadline is an urgency trick/)).toHaveCount(0)
    await expect(page.locator('.results-fail')).toBeVisible()
    const check = bodies.filter((b) => b.url.includes('check_task')).at(-1)
    expect(check.text).toContain('"missed":3')
    expect(check.text).not.toContain('A tight deadline is an urgency trick')

    // Solve it for real: the progress is saved on the server like any attempt.
    for (const name of [/Confirm now/, /URGENT/, /Reply with the 6-digit code/]) await page.getByRole('button', { name }).click()
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-pass')).toBeVisible()
    await page.getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
    await expect(page.locator('.task-answer-view').last()).toBeVisible()
  })

  test('an activity answer cannot be checked for a code task, and bad answers are refused', async ({ page, request }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    const post = (task, answer, lesson = 'cs-02-spot-the-phishing') =>
      page.evaluate(async ([l, t, a]) => {
        const token = (await (await fetch('/api/method/codelab.api.get_session_info')).json()).message.csrf_token
        const res = await fetch('/api/method/codelab.api.check_task', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': token }, body: JSON.stringify({ lesson_id: l, task_id: t, answer: a }) })
        return res.status
      }, [lesson, task, answer])
    expect(await post('email', 'not json')).toBe(400)
    expect(await post('email', '[1]')).toBe(400)
    expect(await post('nope', '{}')).toBe(404)
    expect(await post('print-it', '{}', 'py-print-strings')).toBeGreaterThanOrEqual(400)
    void request
  })

  test('the Cyber Safety course: teachers see the review note on the cyberbullying lesson, students do not; the lesson carries a trusted-adult note and Parent tips', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await page.goto('/codelab#/course/cyber-safety')
    await expect(page.getByRole('heading', { name: 'Cyber Safety and Online Awareness', level: 1 })).toBeVisible()
    await expect(page.getByText('Teacher review recommended')).toHaveCount(0)
    await page.goto('/codelab#/course/cyber-safety/lesson/cs-05-kindness-online-and-cyberbullying')
    await expect(page.getByRole('complementary', { name: 'A note for you' })).toContainText('Talk to a trusted adult')
    await expect(page.getByRole('link', { name: 'Parent tips' })).toBeVisible()
    await page.getByRole('link', { name: 'Parent tips' }).click()
    await expect(page.getByRole('heading', { level: 1, name: /Tips for parents: kindness online and cyberbullying/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Print this page' })).toBeVisible()
    await page.emulateMedia({ media: 'print' })
    await expect(page.getByRole('button', { name: 'Print this page' })).toBeHidden() // the print stylesheet hides the buttons
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.emulateMedia({ media: 'screen' })

    await page.context().clearCookies()
    await visitLogin(page)
    await signIn(page, TEACHER)
    await page.goto('/codelab#/course/cyber-safety')
    await expect(page.getByText('Teacher review recommended')).toHaveCount(1)
  })

  test('the new courses are in the catalogue with their own grade bands', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Courses' }).click()
    await expect(page.getByRole('article').filter({ hasText: 'Computer Basics and Digital Literacy' })).toContainText('Grades 4-6')
    await expect(page.getByRole('article').filter({ hasText: 'Cyber Safety and Online Awareness' })).toContainText('Grades 6-10')
    await page.getByRole('button', { name: /^Cyber Safety/ }).click()
    await expect(page.getByRole('article')).toHaveCount(1)
  })
})

test.describe('curriculum tags and learning objectives', () => {
  test('the course page shows cautious tags as badges and a "What you will learn" list; lessons list their own', async ({ page }) => {
    await visitLogin(page)
    await signIn(page, STUDENT)
    await page.goto('/codelab#/course/computer-basics')
    const tags = page.getByRole('list', { name: 'Topics related to these curricula' })
    await expect(tags.getByRole('listitem').first()).toContainText('Topics related to')
    for (const tag of await tags.getByRole('listitem').allTextContents()) expect(tag).toMatch(/^Topics related to /)
    await expect(page.getByRole('heading', { name: 'What you will learn' })).toBeVisible()
    await expect(page.getByText('Name the main parts of a computer and say what each one does')).toBeVisible()
    await expect(page.getByText(/not an official alignment/)).toBeVisible()
    await page.getByText('What you will learn').nth(1).click() // the first lesson's own list
    await expect(page.getByText('Say what the CPU does')).toBeVisible()
    await page.goto('/codelab#/course/python-basics')
    await expect(page.getByRole('heading', { name: 'What you will learn' })).toHaveCount(0) // courses without objectives show nothing
  })
})
