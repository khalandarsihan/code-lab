// Screenshots of the certificate screens (docs/screenshots), taken from a REAL Frappe site where the student already has an approved
// certificate (run `npm run test:e2e:certificates` against it first).
//   PW_CHROMIUM_PATH=... CODELAB_URL=http://127.0.0.1:8000 CODELAB_SITE=e2e.localhost \
//   CODELAB_STUDENT=... CODELAB_STUDENT_PASSWORD=... CODELAB_ADMIN=... CODELAB_ADMIN_PASSWORD=... node scripts/screenshots-certificates.mjs
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '..', '..', 'docs', 'screenshots')
mkdirSync(out, { recursive: true })
const env = process.env
if (!env.CODELAB_URL || !env.CODELAB_STUDENT || !env.CODELAB_STUDENT_PASSWORD || !env.CODELAB_ADMIN || !env.CODELAB_ADMIN_PASSWORD) {
  throw new Error('set CODELAB_URL and the student and admin credentials')
}
const browser = await chromium.launch({ executablePath: env.PW_CHROMIUM_PATH || undefined })
const headers = env.CODELAB_SITE ? { 'X-Frappe-Site-Name': env.CODELAB_SITE } : {}

async function context({ width = 1280, height = 800, scheme = 'light', lang = 'en', user, password } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, baseURL: env.CODELAB_URL, extraHTTPHeaders: headers, colorScheme: scheme })
  await ctx.addInitScript((l) => {
    try {
      localStorage.setItem('codelab.lang', l)
    } catch { /* storage blocked */ }
  }, lang)
  const page = await ctx.newPage()
  if (user) {
    const res = await page.request.post('/api/method/login', { data: { usr: user, pwd: password } })
    if (!res.ok()) throw new Error(`could not sign in as ${user}`)
  }
  return { ctx, page }
}

const wait = (page, ms = 700) => page.waitForTimeout(ms)

// admin
{
  const { ctx, page } = await context({ height: 1100, user: env.CODELAB_ADMIN, password: env.CODELAB_ADMIN_PASSWORD })
  await page.goto('/codelab#/admin/certificates')
  await page.waitForSelector('table')
  await wait(page)
  await page.screenshot({ path: join(out, 'certificates-admin.png') })
  await page.getByRole('tab', { name: /Eligibility|الاستحقاق/ }).click()
  await page.waitForSelector('table')
  await wait(page)
  await page.screenshot({ path: join(out, 'certificates-eligibility.png') })
  await ctx.close()
}

// student: wide, and a phone in dark mode
{
  const { ctx, page } = await context({ user: env.CODELAB_STUDENT, password: env.CODELAB_STUDENT_PASSWORD })
  await page.goto('/codelab#/certificates')
  await page.waitForSelector('.cert-card img')
  await page.waitForFunction(() => [...document.images].every((i) => i.complete))
  await wait(page)
  await page.screenshot({ path: join(out, 'certificates-student.png') })
  await ctx.close()
}
{
  const { ctx, page } = await context({ width: 390, height: 844, scheme: 'dark', user: env.CODELAB_STUDENT, password: env.CODELAB_STUDENT_PASSWORD })
  await page.goto('/codelab#/certificates')
  await page.waitForSelector('.cert-card img')
  await page.waitForFunction(() => [...document.images].every((i) => i.complete))
  await wait(page)
  await page.screenshot({ path: join(out, 'certificates-student-dark-390.png') })
  await ctx.close()
}

// the public page: a guest
{
  const { ctx, page } = await context({ width: 900, height: 700 })
  const me = await (await (await context({ user: env.CODELAB_STUDENT, password: env.CODELAB_STUDENT_PASSWORD })).page.request.get('/api/method/codelab.api.get_my_certificates')).json()
  const id = me.message[0].certificate_id
  await page.goto(`/verify/${id}`)
  await page.waitForSelector('dl')
  await wait(page, 400)
  await page.screenshot({ path: join(out, 'certificates-verify-valid.png') })
  await page.goto(`/verify/${id.slice(0, -1)}${id.endsWith('A') ? 'B' : 'A'}#/verify/${id.slice(0, -1)}${id.endsWith('A') ? 'B' : 'A'}`)
  await page.reload()
  await page.getByText('We could not find a certificate with that ID.').waitFor()
  await page.screenshot({ path: join(out, 'certificates-verify-not-found.png') })
  await ctx.close()
}
{
  const { ctx, page } = await context({ width: 420, height: 700, lang: 'ar' })
  const me = await (await (await context({ user: env.CODELAB_STUDENT, password: env.CODELAB_STUDENT_PASSWORD })).page.request.get('/api/method/codelab.api.get_my_certificates')).json()
  await page.goto(`/verify/${me.message[0].certificate_id}`)
  await page.waitForSelector('dl')
  await wait(page, 400)
  await page.screenshot({ path: join(out, 'certificates-verify-ar.png') })
  await ctx.close()
}
await browser.close()
console.log('wrote docs/screenshots/certificates-*.png')
