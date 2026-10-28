// Screenshots of the institute screens (docs/screenshots), taken from a REAL Frappe site. It makes its own demo data through the API as the
// platform admin (two institutes, a CSV import, a teacher with two memberships), so run it on a throw-away site, never on a real one.
//   PW_CHROMIUM_PATH=... CODELAB_URL=http://127.0.0.1:8000 CODELAB_SITE=e2e.localhost CODELAB_ADMIN=Administrator CODELAB_ADMIN_PASSWORD=admin \
//   node scripts/screenshots-institutes.mjs
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '..', '..', 'docs', 'screenshots')
mkdirSync(out, { recursive: true })
const { CODELAB_URL: base, CODELAB_SITE: site, CODELAB_ADMIN: admin, CODELAB_ADMIN_PASSWORD: adminPwd } = process.env
if (!base || !admin || !adminPwd) throw new Error('set CODELAB_URL, CODELAB_ADMIN and CODELAB_ADMIN_PASSWORD')

const strings = (lang) => JSON.parse(readFileSync(join(here, '..', 'src', 'i18n', 'locales', `${lang}.json`), 'utf8'))
const get = (o, k) => k.split('.').reduce((x, p) => x?.[p], o)
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined })
const tag = Date.now().toString(36).slice(-4).toUpperCase()
const GREEN = `GREENFIELD${tag}`
const HARBOUR = `HARBOUR${tag}`
const NEW_PASSWORD = 'A-long-new-password-42'

async function open(lang, usr, pwd, { dark = false, viewport = { width: 1280, height: 800 } } = {}) {
  const s = strings(lang)
  const ctx = await browser.newContext({ viewport, baseURL: base, colorScheme: dark ? 'dark' : 'light', extraHTTPHeaders: site ? { 'X-Frappe-Site-Name': site } : {} })
  const page = await ctx.newPage()
  await page.goto('/codelab#/login')
  await page.getByRole('button', { name: lang === 'ar' ? 'العربية' : 'English', exact: true }).click()
  await page.getByLabel(get(s, 'login.user')).fill(usr)
  await page.getByLabel(get(s, 'login.password'), { exact: true }).fill(pwd)
  await page.getByRole('button', { name: get(s, 'login.submit'), exact: true }).click()
  await page.waitForURL(/#\/(home|teacher|change-password)/)
  return { ctx, page }
}

/** A call to the API with the session of `page`. */
async function call(page, method, data) {
  const csrf = (await (await page.request.get('/api/method/codelab.api.get_session_info')).json()).message.csrf_token
  const res = await page.request.post(`/api/method/codelab.api.${method}`, { headers: { 'X-Frappe-CSRF-Token': csrf }, data })
  const body = await res.json()
  if (!res.ok()) throw new Error(`${method}: ${res.status()} ${JSON.stringify(body).slice(0, 300)}`)
  return body.message
}

// ---- demo data ------------------------------------------------------------------------------------------------------------------------
const setup = await open('en', admin, adminPwd)
const A = setup.page
const branding = (name, a, b, who) => ({ short_name: name, accent_primary: a, accent_secondary: b, signatory_name: who, signatory_title: 'Principal', id_prefix: name.slice(0, 2).toUpperCase() })
await call(A, 'save_institute', { data: JSON.stringify({ code: GREEN, title: 'Greenfield School', address: '12 Garden Road', contact_name: 'Hana Head', contact_email: 'office@greenfield.example', plan: 'Standard', max_students: 40, max_teachers: 6, branding: branding('Greenfield', '#1B7F5C', '#20293A', 'N. Okafor') }) })
await call(A, 'save_institute', { data: JSON.stringify({ code: HARBOUR, title: 'Harbour Academy', contact_email: 'hello@harbour.example', plan: 'Pilot', max_students: 10, branding: branding('Harbour', '#2F5DA8', '#EAB12B', 'M. Haddad') }) })
await call(A, 'add_institute_admin', { institute: GREEN, user: `hana.${tag.toLowerCase()}@greenfield.example`, full_name: 'Hana Head' })

const people = {}
async function importCsv(institute, csv, options = {}) {
  await call(A, 'switch_institute', { institute })
  const result = await call(A, 'run_roster_import', { csv_text: csv, create_classes: 1, ...options })
  if (!result.done) throw new Error(`import refused: ${result.problems.join('; ')}`)
  for (const c of result.created) people[c.full_name] = { username: c.username, password: c.temporary_password }
}
const header = 'full_name,role,username,email,existing_username,class\n'
await importCsv(GREEN, `${header}Tara Teacher,Teacher,,,,Grade 6A\nKhalid Al-Sayed,Teacher,,,,Grade 7B\nAsha Verma,Student,,,,Grade 6A\nRavi Kumar,Student,,,,Grade 6A\nMeena Iyer,Student,,,,Grade 6A\nعائشة الأحمد,Student,,,,Grade 6A\nKabir Shah,Student,,,,Grade 7B\nLeila Nasser,Student,,,,Grade 7B\n`)
await importCsv(GREEN, `${header}Ivy Intern,Student,,,,Practice interns\nOmar Intern,Teacher,,,,Practice interns\n`, { practice: 1 })
await importCsv(HARBOUR, `${header}Harbour Head,Teacher,,,,Harbour Year 5\nBea Student,Student,,,,Harbour Year 5\nBen Student,Student,,,,Harbour Year 5\n`)
await call(A, 'save_membership', { user: people['Tara Teacher'].username, role: 'Student', note: 'Teacher at Greenfield, student here' })
await call(A, 'switch_institute', { institute: GREEN })
await setup.ctx.close()

// ---- the screens ----------------------------------------------------------------------------------------------------------------------
const tab = (page, name) => page.getByRole('tab', { name, exact: true }).click()
for (const [lang, dark, suffix] of [['en', false, ''], ['ar', false, '-ar'], ['en', true, '-dark']]) {
  const s = strings(lang)
  const shot = (page, name) => page.screenshot({ path: join(out, `${name}${suffix}.png`) })
  const w = await open(lang, admin, adminPwd, { dark })
  const page = w.page
  await call(page, 'switch_institute', { institute: GREEN })
  await page.goto('/codelab#/admin/institutes')
  await page.reload()
  await page.getByTestId(`institute-row-${GREEN}`).waitFor()
  await page.waitForTimeout(500)
  await shot(page, 'institutes-list')
  if (lang === 'en' && !dark) {
    await page.goto('/codelab#/admin/institute')
    await page.getByTestId('classes-table').waitFor()
    await page.waitForTimeout(400)
    await shot(page, 'institute-classes')
    await tab(page, get(s, 'instituteAdmin.tabs.people'))
    await page.getByTestId('people-table').waitFor()
    await shot(page, 'institute-people')
    await tab(page, get(s, 'instituteAdmin.tabs.import'))
    await page.getByTestId('import-text').fill(`${header}Noor Newcomer,Student,,,,Grade 6A\nAsha Verma,Student,,,,Grade 6A\nFaris Pilot,Pilot,,,,Grade 6A\nSami Student,Student,,,,Grade 9Z\n`)
    await page.getByRole('button', { name: get(s, 'importer.preview') }).click()
    await page.getByTestId('import-rows').waitFor()
    await page.waitForTimeout(400)
    await page.setViewportSize({ width: 1280, height: 1700 })
    await page.screenshot({ path: join(out, 'institute-import.png') })
    await page.setViewportSize({ width: 1280, height: 800 })
    await tab(page, get(s, 'instituteAdmin.tabs.settings'))
    await page.getByTestId('export-json').waitFor()
    await page.setViewportSize({ width: 1280, height: 1900 })
    await page.screenshot({ path: join(out, 'institute-settings.png') })
    await page.setViewportSize({ width: 1280, height: 800 })
    await tab(page, get(s, 'instituteAdmin.tabs.activity'))
    await page.getByTestId('activity-table').waitFor()
    await shot(page, 'institute-activity')
  }
  await w.ctx.close()
}

// the teacher with two memberships: first sign-in, the class page, the switcher, in light and dark
for (const [dark, suffix] of [[false, ''], [true, '-dark']]) {
  const t = await open('en', people['Tara Teacher'].username, dark ? NEW_PASSWORD : people['Tara Teacher'].password, { dark })
  const page = t.page
  if (!dark) {
    await page.getByRole('heading', { name: 'Choose your own password' }).waitFor()
    await page.screenshot({ path: join(out, 'change-password.png') })
  }
  if (!dark) {
    await page.getByLabel('Temporary or current password').fill(people['Tara Teacher'].password)
    await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
    await page.getByLabel('New password again').fill(NEW_PASSWORD)
    await page.getByRole('button', { name: 'Save and continue' }).click()
  }
  await page.waitForURL(/#\/teacher$/)
  const classes = await (await page.request.get('/api/method/codelab.api.get_my_classes')).json()
  await page.goto(`/codelab#/teacher/class/${classes.message[0].name}`)
  await page.getByTestId('roster-table').waitFor()
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(out, `class-page${suffix}.png`) })
  if (!dark) {
    await page.getByTestId('institute-switcher').click()
    await page.getByTestId(`institute-option-${HARBOUR}`).waitFor()
    await page.screenshot({ path: join(out, 'institute-switcher.png'), clip: { x: 640, y: 0, width: 640, height: 260 } })
  }
  await t.ctx.close()
}
await browser.close()
console.log(`screenshots written to ${out}`)
