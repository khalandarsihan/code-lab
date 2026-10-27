// Accessibility checks with axe-core (WCAG 2.0/2.1 A and AA, which includes colour contrast) on the Job 6 screens: the two course pages,
// the pretend workshop, a flowchart, a trace table and the automation workspace (before and after a run), in the light theme, the dark
// theme and Arabic (right to left), against the mock Frappe site. Run with `npm run test:app` (or this file alone).
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const PASSWORD = process.env.MOCK_PASSWORD
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const VARIANTS = [
  { name: 'light', theme: 'light', lang: 'en' },
  { name: 'dark', theme: 'dark', lang: 'en' },
  { name: 'arabic', theme: 'light', lang: 'ar' },
  { name: 'arabic-dark', theme: 'dark', lang: 'ar' },
]

test.beforeEach(async ({ request }) => {
  await request.post('/__mock/reset')
})

async function open(page, variant) {
  await page.addInitScript(({ theme, lang }) => {
    localStorage.setItem('codelab.prefs.v1', JSON.stringify({ theme, sound: false, motion: 'system' }))
    localStorage.setItem('codelab.lang', lang)
  }, variant)
  await page.goto('about:blank')
  await page.goto('/codelab#/login')
  await page.getByLabel(/^(Email or username|البريد الإلكتروني أو اسم المستخدم)/).fill('student2@codelab.test')
  await page.getByLabel(/^(Password|كلمة المرور)$/).fill(PASSWORD)
  await page.locator('form button[type="submit"]').click()
  await expect(page.locator('section#rewards')).toBeVisible()
}

async function passTasks(page, lessonId, count) {
  await page.evaluate(async ({ lessonId, count }) => {
    const info = await (await fetch('/api/method/codelab.api.get_session_info')).json()
    const lesson = (await (await fetch(`/api/method/codelab.api.get_lesson?lesson_id=${lessonId}`)).json()).message
    for (const task of lesson.tasks.slice(0, count)) {
      await fetch('/api/method/codelab.api.save_attempt', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': info.message.csrf_token }, body: JSON.stringify({ lesson_id: lessonId, task_id: task.id, code: '{}', tests_passed: 1, tests_total: 1 }) })
    }
  }, { lessonId, count })
}

const describe = (violations) => violations.map((v) => ({ rule: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')} :: ${(n.failureSummary ?? '').split('\n').slice(1, 3).join(' | ')} :: ${n.html.slice(0, 160)}`) }))
// Blockly's own ARIA structure (see a11y.spec.js): only these two rules are set aside, and only inside the block canvas.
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
  test.describe(`accessibility (Job 6): ${variant.name}`, () => {
    test('the two course pages', async ({ page }) => {
      await open(page, variant)
      for (const slug of ['robotics-society', 'smart-systems']) {
        await page.goto('about:blank')
        await page.goto(`/codelab#/course/${slug}`)
        await expect(page.locator('main h1')).toBeVisible()
        await audit(page, slug)
      }
    })

    test('the pretend workshop, a flowchart and a trace table', async ({ page }) => {
      await open(page, variant)
      for (const [lesson, task, ready] of [
        ['rs-02-safe-robots', 2, '.mock-workshop'],
        ['sm-02-algorithms-and-flowcharts', 0, '.fc-svg'],
        ['sm-02-algorithms-and-flowcharts', 4, '.tt-table'],
      ]) {
        await passTasks(page, lesson, task)
        await page.goto('about:blank')
        await page.goto(`/codelab#/lesson/${lesson}`)
        await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 })
        await audit(page, `${lesson} task ${task + 1}`)
      }
    })

    test('the automation workspace, before and after a run', async ({ page }) => {
      await open(page, variant)
      await passTasks(page, 'sm-05-smart-greenhouse', 1)
      await page.goto('about:blank')
      await page.goto('/codelab#/lesson/sm-05-smart-greenhouse')
      await expect(page.locator('[data-task-type="automation"] .auto-svg')).toBeVisible({ timeout: 30_000 })
      await audit(page, 'automation before a run')
      const ws = page.locator('.task-workspace')
      await ws.getByRole('button', { name: '8×' }).click()
      await ws.locator('.nav-controls').first().getByRole('button').first().click() // Run, whatever the language
      await expect(ws.locator('.auto-feedback')).toBeVisible({ timeout: 60_000 })
      await audit(page, 'automation after a run')
      await ws.getByRole('tab').nth(1).click() // the graph
      await expect(ws.locator('.auto-plot')).toBeVisible()
      await audit(page, 'automation graph')
    })
  })
}
