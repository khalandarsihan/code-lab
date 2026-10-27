// Accessibility checks with axe-core (WCAG 2.0/2.1 A and AA, which includes colour contrast) on the main screens, in the light
// theme, the dark theme and Arabic (right-to-left), against the mock Frappe site. Run with `npm run test:a11y`.
// axe is run from node_modules and injected into the page: nothing is fetched from the internet.
import AxeBuilder from '@axe-core/playwright'
import { test, expect } from '@playwright/test'

const PASSWORD = process.env.MOCK_PASSWORD
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

test.beforeEach(async ({ request }) => {
  await request.post('/__mock/reset')
})

const VARIANTS = [
  { name: 'light', theme: 'light', lang: 'en' },
  { name: 'dark', theme: 'dark', lang: 'en' },
  { name: 'arabic', theme: 'light', lang: 'ar' },
  { name: 'arabic-dark', theme: 'dark', lang: 'ar' },
]

async function open(page, variant) {
  await page.addInitScript(({ theme, lang }) => {
    localStorage.setItem('codelab.prefs.v1', JSON.stringify({ theme, sound: false, motion: 'system' }))
    localStorage.setItem('codelab.lang', lang)
  }, variant)
  await page.goto('about:blank')
  await page.goto('/codelab#/login')
}

async function signIn(page, email) {
  await page.getByLabel(/^(Email or username|البريد الإلكتروني أو اسم المستخدم)/).fill(email)
  await page.getByLabel(/^(Password|كلمة المرور)$/).fill(PASSWORD)
  await page.locator('form button[type="submit"]').click()
}

/** Marks the first tasks of a lesson as passed on the (mock) server, so the page lets the student go on to the next one. */
async function passTasks(page, lessonId, count) {
  await page.evaluate(
    async ({ lessonId, count }) => {
      const info = await (await fetch('/api/method/codelab.api.get_session_info')).json()
      const lesson = (await (await fetch(`/api/method/codelab.api.get_lesson?lesson_id=${lessonId}`)).json()).message
      for (const task of lesson.tasks.slice(0, count)) {
        const total = task.type && task.type !== 'code' ? 1 : task.tests.length
        const res = await fetch('/api/method/codelab.api.save_attempt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': info.message.csrf_token },
          body: JSON.stringify({ lesson_id: lessonId, task_id: task.id, code: '{}', tests_passed: total, tests_total: total }),
        })
        if (!res.ok) throw new Error(`save_attempt ${task.id}: ${res.status} ${await res.text()}`)
      }
    },
    { lessonId, count },
  )
}

const describe = (violations) =>
  violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')} :: ${(n.failureSummary ?? '').split('\n').slice(1, 3).join(' | ')} :: ${n.html.slice(0, 160)}`),
  }))

// The block canvas is drawn by the Blockly library, whose own ARIA markup (a listbox that holds figures) fails two structure
// rules. Everything else is still checked inside it (colour contrast, names, ...), and every block program can also be read
// and written as text, which is the accessible way in; so only these two rules are set aside, and only there.
const BLOCKLY_STRUCTURE_RULES = ['aria-required-children', 'aria-required-parent']

async function audit(page, label) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).exclude('.injectionDiv').analyze()
  let violations = describe(results.violations)
  if ((await page.locator('.injectionDiv').count()) > 0) {
    const inside = await new AxeBuilder({ page }).withTags(TAGS).include('.injectionDiv').disableRules(BLOCKLY_STRUCTURE_RULES).analyze()
    violations = [...violations, ...describe(inside.violations)]
  }
  expect(violations, `${label}: accessibility violations`).toEqual([])
}

for (const variant of VARIANTS) {
  test.describe(`accessibility: ${variant.name}`, () => {
    test('the sign-in page', async ({ page }) => {
      await open(page, variant)
      await expect(page.locator('html')).toHaveAttribute('data-theme', variant.theme)
      await expect(page.locator('html')).toHaveAttribute('dir', variant.lang === 'ar' ? 'rtl' : 'ltr')
      await expect(page.locator('form button[type="submit"]')).toBeVisible()
      await audit(page, 'login')
    })

    test('the student pages: home with rewards, courses, a course', async ({ page }) => {
      await open(page, variant)
      await signIn(page, 'student2@codelab.test')
      await expect(page.locator('section#rewards')).toBeVisible()
      await audit(page, 'home')
      await page.goto('/codelab#/courses')
      await expect(page.getByRole('article').first()).toBeVisible()
      await audit(page, 'courses')
      await page.goto('/codelab#/course/python-basics')
      await expect(page.locator('main h1')).toBeVisible()
      await audit(page, 'course')
    })

    test('lessons: a quiz, the grid robot, the navigation robot and a circuit', async ({ page }) => {
      await open(page, variant)
      await signIn(page, 'student2@codelab.test')
      await expect(page.locator('section#rewards')).toBeVisible()
      for (const [path, task, ready] of [
        ['/codelab#/course/computer-basics/lesson/cb-01-parts-of-a-computer', 0, '[data-task-type="match"]'],
        ['/codelab#/course/robot-grid-world/lesson/rg-01-give-commands', 0, '[data-task-type="robot_grid"]'],
        ['/codelab#/course/robot-navigation/lesson/rn-02-distance-sensors', 1, '[data-task-type="robot_nav"] .nav-svg'],
        ['/codelab#/course/circuits-basics/lesson/ce-02-switches-and-buttons', 0, '[data-task-type="circuit"] .circuit-board-wrap'],
        ['/codelab#/course/robot-challenges/lesson/rc-05-sumo-bots', 1, '[data-task-type="robot_sumo"] .nav-svg'],
      ]) {
        await passTasks(page, path.split('/').pop(), task)
        await page.goto('about:blank')
        await page.goto(path)
        await expect(page.locator('.task-panel')).toBeVisible({ timeout: 30_000 })
        // the lab opens on the first task that is not passed yet, which is the one after those just passed
        await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 })
        await audit(page, path)
      }
    })

    test('code lessons (Python, web, SQL) with the code editor, and the user menu', async ({ page }) => {
      await open(page, variant)
      await signIn(page, 'student2@codelab.test')
      await expect(page.locator('section#rewards')).toBeVisible()
      for (const path of [
        '/codelab#/course/python-basics/lesson/py-print-strings',
        '/codelab#/course/html-css-basics/lesson/web-my-school',
        '/codelab#/course/sql-fundamentals/lesson/sql-select-columns',
      ]) {
        await page.goto('about:blank')
        await page.goto(path)
        await expect(page.locator('.cm-editor').first()).toBeVisible({ timeout: 60_000 })
        await audit(page, path)
      }
      await page.goto('/codelab#/home')
      await page.getByRole('button', { name: /Account menu|قائمة حساب/ }).click()
      await expect(page.getByRole('menu')).toBeVisible()
      await audit(page, 'user menu')
    })

    test('the teacher pages', async ({ page }) => {
      await open(page, variant)
      await signIn(page, 'teacher@codelab.test')
      await expect(page.getByRole('table')).toBeVisible()
      await audit(page, 'teacher home')
      await page.goto('about:blank')
      await page.goto('/codelab#/teacher/tests')
      await expect(page.locator('main h1')).toBeVisible()
      await audit(page, 'tests list')
      await page.goto('about:blank')
      await page.goto('/codelab#/teacher/class/CLASS-00001/challenges')
      await expect(page.locator('main h1')).toBeVisible()
      await audit(page, 'challenges')
      await page.goto('about:blank')
      await page.goto('/codelab#/teacher/class/CLASS-00001/heatmap')
      await expect(page.locator('main h1, main [role="alert"]').first()).toBeVisible({ timeout: 20_000 })
      await audit(page, 'heatmap')
      await page.goto('about:blank')
      await page.goto('/codelab#/teacher/tests/new')
      await expect(page.locator('main h1')).toBeVisible()
      await audit(page, 'test builder')
    })
  })
}
