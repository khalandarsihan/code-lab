// End-to-end test of timed tests against a REAL Frappe site with the real marker service (not part of the mock-site tests).
// A teacher builds and publishes a test in the UI; a student starts it, answers a multiple choice and a code task and submits;
// the marker marks it; the teacher overrides a score and releases; the student sees the result. Run once in English and once in Arabic.
//
// Needs: a bench with the app installed, demo data (bench execute codelab.demo.seed), a worker for the `long` queue,
// the scheduler, and a marker configured (see marker/README.md); the front end built with `npm run build:frappe`.
//   CODELAB_URL=http://localhost:8000  CODELAB_TEACHER=teacher@codelab.test  CODELAB_TEACHER_PASSWORD=...
//   CODELAB_STUDENT=student3@codelab.test  CODELAB_STUDENT_PASSWORD=...
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const BASE = process.env.CODELAB_URL
const TEACHER = process.env.CODELAB_TEACHER
const TEACHER_PASSWORD = process.env.CODELAB_TEACHER_PASSWORD
const STUDENT = process.env.CODELAB_STUDENT
const STUDENT_PASSWORD = process.env.CODELAB_STUDENT_PASSWORD
const SITE = process.env.CODELAB_SITE

test.skip(!BASE || !TEACHER || !TEACHER_PASSWORD || !STUDENT || !STUDENT_PASSWORD, 'set CODELAB_URL, CODELAB_TEACHER(_PASSWORD) and CODELAB_STUDENT(_PASSWORD)')
test.use({ baseURL: BASE, extraHTTPHeaders: SITE ? { 'X-Frappe-Site-Name': SITE } : {} })
test.describe.configure({ mode: 'serial' })
test.setTimeout(150_000)

const strings = (lang) => JSON.parse(readFileSync(new URL(`../src/i18n/locales/${lang}.json`, import.meta.url), 'utf8'))
const get = (obj, key) => key.split('.').reduce((o, k) => o?.[k], obj)
const pad = (n) => String(n).padStart(2, '0')
const local = (ms) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

async function signIn(page, lang, usr, pwd) {
  const s = strings(lang)
  await page.goto('/codelab#/login')
  await page.getByRole('button', { name: lang === 'ar' ? 'العربية' : 'English', exact: true }).click()
  await page.getByLabel(get(s, 'login.user')).fill(usr)
  await page.getByLabel(get(s, 'login.password'), { exact: true }).fill(pwd)
  await page.getByRole('button', { name: get(s, 'login.submit'), exact: true }).click()
  await page.waitForURL(/#\/(home|teacher)/)
}

for (const lang of ['en', 'ar']) {
  test.describe(`timed test, ${lang === 'en' ? 'English' : 'Arabic'}`, () => {
    const s = strings(lang)
    const t = (key, vars = {}) => get(s, key).replace(/\{\{(\w+)\}\}/g, (_, n) => vars[n])
    const title = `E2E ${lang} ${Date.now()}`
    let testId

    test('the teacher builds and publishes a test', async ({ browser }) => {
      const page = await (await browser.newContext()).newPage()
      const crashes = []
      page.on('pageerror', (e) => crashes.push(e.message)) // an uncaught error in the app fails the test
      await signIn(page, lang, TEACHER, TEACHER_PASSWORD)
      expect(await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir])).toEqual([lang, lang === 'ar' ? 'rtl' : 'ltr'])
      await page.goto('/codelab#/teacher/tests/new')
      await page.locator('#f-title').fill(title)
      await page.locator('#f-start').fill(local(Date.now() - 10 * 60_000))
      await page.locator('#f-end').fill(local(Date.now() + 3 * 3600_000))
      await page.locator('#f-duration').fill('30')
      await page.locator('#f-release').selectOption('Manual')
      await page.getByRole('button', { name: t('common.next'), exact: true }).click()
      await page.locator('.class-pick input[type=checkbox]').first().check()
      await page.getByRole('button', { name: t('common.next'), exact: true }).click()
      // a multiple choice question
      await page.getByRole('button', { name: t('teacherTests.builder.writeMcq') }).click()
      await page.getByRole('button', { name: t('teacherTests.builder.addMcq') }).click()
      await page.getByLabel(t('teacherTests.builder.question'), { exact: true }).fill('2 + 2 = ?')
      await page.getByLabel(t('teacherTests.builder.optionN', { number: '1' }), { exact: true }).fill('3')
      await page.getByLabel(t('teacherTests.builder.optionN', { number: '2' }), { exact: true }).fill('4')
      await page.getByLabel(t('teacherTests.builder.markCorrect', { number: '2' })).check()
      // a code task from the course browser
      await page.getByRole('button', { name: t('teacherTests.builder.pickTasks') }).click()
      await page.locator('.browser-lesson > summary').first().click()
      await page.locator('.browser-task').first().getByRole('button', { name: t('teacherTests.builder.add'), exact: true }).click()
      await page.locator('.marks-input').nth(1).fill('4')
      await page.getByRole('button', { name: t('common.next'), exact: true }).click()
      await page.getByRole('button', { name: t('teacherTests.builder.publish'), exact: true }).click()
      await page.waitForSelector('.tests-table')
      const row = page.locator('.tests-table tbody tr', { hasText: title })
      await expect(row).toBeVisible()
      testId = (await row.locator('th a').getAttribute('href')).match(/tests\/([^/]+)/)[1]
      await expect(row.locator('.ds-badge').first()).toHaveText(t('teacherTests.status.Open'))
      expect(crashes).toEqual([])
      await page.context().close()
    })

    test('the student takes the test and submits', async ({ browser }) => {
      const page = await (await browser.newContext()).newPage()
      await signIn(page, lang, STUDENT, STUDENT_PASSWORD)
      await page.waitForSelector('.test-row')
      await page.locator('.test-row', { hasText: title }).getByRole('link', { name: t('tests.action.start') }).click()
      await page.locator('input[type=checkbox]').check()
      await page.locator('.test-start button').click()
      await page.waitForSelector('.test-bar')
      // no solutions or answers are on the wire
      const session = await page.evaluate(async (id) => (await fetch(`/api/method/codelab.api.get_test_session?test=${id}`)).text(), testId)
      expect(session).not.toContain('correct_option')
      expect(session).not.toContain('"solution"')
      await expect(page.locator('[role=timer]')).toBeVisible()
      await page.getByLabel('4', { exact: true }).check()
      await expect(page.locator('.save-indicator')).toContainText(t('tests.save.saved'))
      await page.locator('.test-nav-btn').nth(1).click()
      await page.waitForSelector('.cm-editor', { timeout: 90_000 })
      await page.locator('.cm-content').first().click()
      await page.keyboard.press('Control+A')
      await page.keyboard.type('print("Asha")')
      await expect(page.locator('.save-indicator')).toContainText(t('tests.save.saved'), { timeout: 15_000 })
      await page.getByRole('button', { name: t('tests.session.submit'), exact: true }).click()
      await page.getByRole('button', { name: t('tests.submit.confirm') }).click()
      await expect(page.getByRole('heading', { name: t('tests.session.submitted') })).toBeVisible({ timeout: 30_000 })
      await page.context().close()
    })

    test('the marker marks it; the teacher overrides a score and releases', async ({ browser }) => {
      const page = await (await browser.newContext()).newPage()
      await signIn(page, lang, TEACHER, TEACHER_PASSWORD)
      await page.goto(`/codelab#/teacher/tests/${testId}/results`)
      const marked = () => page.locator('.student-table tbody tr', { hasText: t('teacherTests.results.state.marked') })
      // wait for the background job and the marker (a few seconds to a minute)
      await expect(async () => {
        await page.reload()
        await page.waitForSelector('.student-table')
        await expect(marked()).toHaveCount(1, { timeout: 2000 })
      }).toPass({ timeout: 100_000, intervals: [3000] })
      await marked().locator('.student-link').click()
      await page.waitForSelector('.answer-block')
      const codeBlock = page.locator('.answer-block').nth(1)
      await expect(codeBlock).toContainText(t('teacherTests.results.autoMarking'))
      await codeBlock.locator('input[type=number]').fill('1.5')
      await codeBlock.getByRole('button', { name: t('teacherTests.results.saveScore') }).click()
      await expect(page.locator('.audit-list')).toBeVisible()
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: t('teacherTests.results.releaseAll') }).click()
      await page.context().close()
    })

    test('the student sees the result: the overridden score, correct answers and no solution', async ({ browser }) => {
      const page = await (await browser.newContext()).newPage()
      await signIn(page, lang, STUDENT, STUDENT_PASSWORD)
      await page.locator('.test-row', { hasText: title }).getByRole('link', { name: t('tests.action.result') }).click()
      await page.waitForSelector('.result-summary')
      const latin = (text) => text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace('٫', '.')
      // 1 mark for the multiple choice + the teacher's 1.5 override of the code task (the marker had given it 4)
      expect(latin(await page.locator('.result-big').innerText())).toContain('2.5')
      await expect(page.locator('.mcq-tag.is-correct')).toBeVisible()
      expect(await page.content()).not.toContain('SOLUTION')
      await page.context().close()
    })
  })
}
