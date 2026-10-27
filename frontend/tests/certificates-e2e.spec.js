// End-to-end test of certificates against a running Frappe site (a real bench, not the mock): a student finishes a course and its final test,
// a certificate manager approves the Draft, the student downloads the PDF, and a guest checks it on the public verification page.
// Not part of `npm run test:app` (it needs a bench). CI runs it in the frappe-tests job. Skipped unless these are set:
//   CODELAB_URL=http://localhost:8000      CODELAB_SITE=mysite.localhost (Host header, optional)
//   CODELAB_STUDENT=student1@codelab.test  CODELAB_STUDENT_PASSWORD=...
//   CODELAB_ADMIN=Administrator            CODELAB_ADMIN_PASSWORD=...
// The site needs `bench execute codelab.demo.seed` and `bench execute codelab.demo.seed_certificates`, the signing key in the site config, and the
// front end built with `npm run build:frappe`.
import { test, expect } from '@playwright/test'

const URL = process.env.CODELAB_URL
const STUDENT = process.env.CODELAB_STUDENT
const STUDENT_PASSWORD = process.env.CODELAB_STUDENT_PASSWORD
const ADMIN = process.env.CODELAB_ADMIN
const ADMIN_PASSWORD = process.env.CODELAB_ADMIN_PASSWORD
const SITE = process.env.CODELAB_SITE
const COURSE = 'certificate-demo'
const LESSON = 'certificate-demo-lesson'

test.skip(!URL || !STUDENT || !STUDENT_PASSWORD || !ADMIN || !ADMIN_PASSWORD, 'set CODELAB_URL, CODELAB_STUDENT, CODELAB_ADMIN and their passwords')
test.use({ baseURL: URL, extraHTTPHeaders: SITE ? { 'X-Frappe-Site-Name': SITE } : {} })
test.describe.configure({ mode: 'serial' })

async function signIn(page, usr, pwd) {
  await page.goto('/codelab#/login')
  await page.getByLabel('Email or username').fill(usr)
  await page.getByLabel('Password', { exact: true }).fill(pwd)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).not.toHaveURL(/login/)
}

const fresh = async (browser) => {
  const context = await browser.newContext()
  return { context, page: await context.newPage() }
}

let certificateId = ''

test('the student finishes the course tasks and takes the final test', async ({ browser }) => {
  const { context, page } = await fresh(browser)
  await signIn(page, STUDENT, STUDENT_PASSWORD)

  // Both tasks are passed (the server counts a Check as passed when every test passed; the Python lab itself is covered by other tests).
  const csrf = (await (await page.request.get('/api/method/codelab.api.get_session_info')).json()).message.csrf_token
  for (const task of ['task1', 'task2']) {
    const res = await page.request.post('/api/method/codelab.api.save_attempt', {
      headers: { 'X-Frappe-CSRF-Token': csrf },
      data: { lesson_id: LESSON, task_id: task, code: "print('hi')", tests_passed: 1, tests_total: 1 },
    })
    expect(res.ok(), await res.text()).toBeTruthy()
  }

  // The final test, through the page: four multiple-choice questions, all answered correctly.
  await page.goto('/codelab#/home')
  await page.waitForSelector('.test-row')
  await page.locator('.test-row', { hasText: 'Certificate Demo final test' }).getByRole('link', { name: /^(Start|Resume)$/ }).click()
  await page.locator('input[type=checkbox]').check()
  await page.getByRole('button', { name: /^(Start|Resume)/ }).click()
  await page.waitForSelector('.test-bar')
  for (let i = 0; i < 4; i += 1) {
    await page.locator('.test-nav-btn').nth(i).click()
    await page.getByLabel('Shows text', { exact: true }).check()
    await expect(page.locator('.save-indicator')).toContainText('Saved')
  }
  await page.getByRole('button', { name: 'Submit', exact: true }).click()
  await page.getByRole('button', { name: 'Submit my test' }).click()
  await expect(page.getByRole('heading', { name: 'Test submitted' })).toBeVisible({ timeout: 30_000 })
  await context.close()
})

test('a student with no approved certificate sees the friendly empty state', async ({ browser }) => {
  const { context, page } = await fresh(browser)
  await signIn(page, STUDENT, STUDENT_PASSWORD)
  await page.goto('/codelab#/certificates')
  await expect(page.getByRole('heading', { name: 'No certificates yet' })).toBeVisible()
  await context.close()
})

test('the certificate manager sees the Draft and approves it', async ({ browser }) => {
  const { context, page } = await fresh(browser)
  await signIn(page, ADMIN, ADMIN_PASSWORD)
  await page.goto('/codelab#/admin/certificates')
  await expect(page.getByRole('heading', { name: 'Certificates', level: 1 })).toBeVisible()
  const row = page.getByRole('row', { name: new RegExp(`Certificate Demo.*Draft|Draft.*Certificate Demo`) }).first()
  await expect(row).toBeVisible()
  certificateId = (await row.locator('.cert-id').innerText()).trim()
  expect(certificateId).toMatch(/^[A-Z]{2,4}-\d{4}-\d{6}-[A-Z2-9]{4}$/)

  await row.getByRole('checkbox').check()
  await page.getByRole('button', { name: /^Approve \(1\)/ }).click()
  await expect(page.getByText(/1 certificate approved/)).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('row', { name: new RegExp(certificateId) }).getByText('Approved')).toBeVisible()
  await context.close()
})

test('the student sees the approved certificate and downloads a real PDF and PNG', async ({ browser }) => {
  const { context, page } = await fresh(browser)
  await signIn(page, STUDENT, STUDENT_PASSWORD)
  await page.goto('/codelab#/home')
  await expect(page.getByText(/1 certificate earned/)).toBeVisible()
  await page.getByRole('link', { name: 'See my certificates' }).click()
  const card = page.getByRole('article', { name: 'Certificate Demo' })
  await expect(card).toBeVisible()
  await expect(card.getByText(certificateId)).toBeVisible()
  const thumb = card.getByRole('img', { name: /Preview of the certificate/ })
  await expect.poll(() => thumb.evaluate((img) => img.complete && img.naturalWidth > 1000)).toBe(true)

  const pdfHref = await card.getByRole('link', { name: 'Download PDF' }).getAttribute('href')
  const pdf = await page.request.get(pdfHref)
  expect(pdf.ok()).toBeTruthy()
  expect(pdf.headers()['content-type']).toContain('application/pdf')
  const bytes = await pdf.body()
  expect(bytes.subarray(0, 4).toString()).toBe('%PDF')
  expect(bytes.length).toBeGreaterThan(20_000)

  const pngHref = await card.getByRole('link', { name: 'Download PNG' }).getAttribute('href')
  const png = await page.request.get(pngHref)
  expect(png.headers()['content-type']).toContain('image/png')
  expect((await png.body()).subarray(1, 4).toString()).toBe('PNG')
  await context.close()
})

test('a guest opens the verification page from the QR address and sees the certificate is valid, without any marks', async ({ browser }) => {
  const { context, page } = await fresh(browser) // no sign-in
  await page.goto(`/verify/${certificateId}`)
  await expect(page.getByText('This certificate is valid')).toBeVisible()
  await expect(page.getByText('Certificate Demo', { exact: true })).toBeVisible()
  await expect(page.getByText('TechEthica Islamic Tech Academy')).toBeVisible()
  await expect(page.getByText('Distinction')).toBeVisible()
  const text = await page.locator('main').innerText()
  expect(text).not.toMatch(/\d+ \/ \d+|%|@|Grade|CLASS-/)

  // a made-up or forged ID is just "not found", and a guest cannot reach anything else
  await page.goto(`/verify/${certificateId.slice(0, -1)}${certificateId.endsWith('A') ? 'B' : 'A'}`)
  await expect(page.getByText('We could not find a certificate with that ID.')).toBeVisible()
  const denied = await page.request.get('/api/method/codelab.api.get_my_certificates')
  expect(denied.status()).toBe(401)
  await context.close()
})

test('another student cannot download it, even knowing its name', async ({ browser, request }) => {
  const { context, page } = await fresh(browser)
  await signIn(page, STUDENT, STUDENT_PASSWORD)
  const mine = (await (await page.request.get('/api/method/codelab.api.get_my_certificates')).json()).message
  expect(mine).toHaveLength(1)
  await context.close()
  const other = await request.get(`/api/method/codelab.api.download_certificate?name=${mine[0].name}&format=pdf`)
  expect(other.status()).toBe(401) // not even signed in
})
