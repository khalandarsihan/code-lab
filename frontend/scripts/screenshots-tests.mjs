// Screenshots of timed tests, results and the heatmap, in English and Arabic (docs/screenshots), taken from a REAL Frappe site
// that already has a released test result for the student (run `npm run test:e2e:tests` against it first).
//   PW_CHROMIUM_PATH=... CODELAB_URL=http://127.0.0.1:8000 CODELAB_TEACHER=... CODELAB_TEACHER_PASSWORD=... \
//   CODELAB_STUDENT=... CODELAB_STUDENT_PASSWORD=... node scripts/screenshots-tests.mjs
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '..', '..', 'docs', 'screenshots')
mkdirSync(out, { recursive: true })
const { CODELAB_URL: base, CODELAB_TEACHER: teacher, CODELAB_TEACHER_PASSWORD: teacherPwd, CODELAB_STUDENT: student, CODELAB_STUDENT_PASSWORD: studentPwd } = process.env
if (!base || !teacher || !teacherPwd || !student || !studentPwd) throw new Error('set CODELAB_URL and the teacher and student credentials')

const strings = (lang) => JSON.parse(readFileSync(join(here, '..', 'src', 'i18n', 'locales', `${lang}.json`), 'utf8'))
const get = (o, k) => k.split('.').reduce((x, p) => x?.[p], o)
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined })

async function session(lang, usr, pwd) {
  const s = strings(lang)
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, baseURL: base })
  const page = await ctx.newPage()
  await page.goto('/codelab#/login')
  await page.getByRole('button', { name: lang === 'ar' ? 'العربية' : 'English', exact: true }).click()
  await page.getByLabel(get(s, 'login.user')).fill(usr)
  await page.getByLabel(get(s, 'login.password'), { exact: true }).fill(pwd)
  await page.getByRole('button', { name: get(s, 'login.submit'), exact: true }).click()
  await page.waitForURL(/#\/(home|teacher)/)
  return { ctx, page }
}
const api = async (page, method) => (await (await page.request.get(`/api/method/codelab.api.${method}`)).json()).message

for (const lang of ['en', 'ar']) {
  const shot = (page, name) => page.screenshot({ path: join(out, `${name}-${lang}.png`) })

  const t = await session(lang, teacher, teacherPwd)
  const listed = await api(t.page, 'list_tests')
  const tests = Array.isArray(listed) ? listed : listed.tests
  const released = tests.find((x) => x.title.startsWith(`E2E ${lang}`) && x.status !== 'Draft') ?? tests[0]
  const classes = await api(t.page, 'get_my_classes')
  await t.page.goto('/codelab#/teacher/tests')
  await t.page.waitForSelector('.tests-table')
  await shot(t.page, 'teacher-tests')
  await t.page.goto('/codelab#/teacher/tests/new')
  await t.page.waitForSelector('#f-title')
  await t.page.locator('#f-title').fill(lang === 'ar' ? 'اختبار بايثون' : 'Python basics quiz')
  await shot(t.page, 'test-builder')
  await t.page.goto(`/codelab#/teacher/tests/${released.id}/results`)
  await t.page.waitForSelector('.student-table')
  await t.page.waitForTimeout(600)
  await shot(t.page, 'test-results')
  await t.page.locator('.student-table tbody tr', { hasText: get(strings(lang), 'teacherTests.results.state.marked') }).first().locator('.student-link').click()
  await t.page.locator('.answer-block').first().waitFor()
  await t.page.waitForTimeout(400)
  await shot(t.page, 'test-attempt')
  await t.page.goto(`/codelab#/teacher/class/${classes[0].name}/heatmap`)
  await t.page.waitForSelector('table')
  await t.page.waitForTimeout(800)
  await shot(t.page, 'heatmap')
  await t.ctx.close()

  const s = await session(lang, student, studentPwd)
  await s.page.waitForTimeout(800)
  await shot(s.page, 'student-home-tests')
  await s.page.goto(`/codelab#/test/${released.id}/result`)
  await s.page.waitForSelector('.result-summary')
  await s.page.waitForTimeout(600)
  await shot(s.page, 'test-result')
  await s.ctx.close()
}
await browser.close()
console.log(`screenshots written to ${out}`)
