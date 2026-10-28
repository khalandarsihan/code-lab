// End-to-end test of institutes against a running Frappe site (a real bench, not the mock):
//  1. the platform admin creates an institute through the screens, gives it its first administrator, and imports a CSV of a teacher and two
//     students (usernames are made up, temporary passwords come back once as a download);
//  2. a second institute is made the same way, and the teacher is also given a student role there (two memberships);
//  3. the teacher signs in with the temporary password (forced change), sees only the first institute's class, switches institutes (checked by
//     the server) and sees only the second one, as a student;
//  4. a student signs in and sees only their own data: the teacher's pages and the class roster answer "no".
// Not part of `npm run test:app` (it needs a bench). CI runs it in the frappe-tests job. Skipped unless these are set:
//   CODELAB_URL=http://localhost:8000      CODELAB_SITE=mysite.localhost (Host header, optional)
//   CODELAB_ADMIN=Administrator            CODELAB_ADMIN_PASSWORD=...
// The front end must be built with `npm run build:frappe`.
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const URL = process.env.CODELAB_URL
const ADMIN = process.env.CODELAB_ADMIN
const ADMIN_PASSWORD = process.env.CODELAB_ADMIN_PASSWORD
const SITE = process.env.CODELAB_SITE
const RUN = Date.now().toString(36).slice(-5).toUpperCase() // so the test can be run again on the same site
const ACME = `ACME${RUN}`
const BETA = `BETA${RUN}`
const NEW_PASSWORD = 'A-long-new-password-42'

test.skip(!URL || !ADMIN || !ADMIN_PASSWORD, 'set CODELAB_URL, CODELAB_ADMIN and CODELAB_ADMIN_PASSWORD')
test.use({ baseURL: URL, extraHTTPHeaders: SITE ? { 'X-Frappe-Site-Name': SITE } : {} })
test.describe.configure({ mode: 'serial' })

const people = {} // full name -> { username, password }, read from the downloaded credentials sheets

async function fresh(browser) {
  const context = await browser.newContext({ acceptDownloads: true })
  return { context, page: await context.newPage() }
}

async function signIn(page, usr, pwd) {
  await page.goto('about:blank')
  await page.goto('/codelab#/login')
  await page.getByLabel('Email or username').fill(usr)
  await page.getByLabel('Password', { exact: true }).fill(pwd)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

async function createInstitute(page, name, code) {
  await page.goto('/codelab#/admin/institutes')
  await page.getByRole('button', { name: 'New institute' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name', { exact: true }).fill(name)
  await dialog.getByLabel('Short code').fill(code)
  await dialog.getByLabel('Signatory name').fill('A. Principal')
  await dialog.getByLabel('Signatory title').fill('Principal')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId(`institute-row-${code}`)).toBeVisible()
}

async function manage(page, title, code) {
  await page.goto('/codelab#/admin/institutes')
  await page.getByTestId(`institute-row-${code}`).getByRole('button', { name: `Manage ${title}` }).click()
  await expect(page).toHaveURL(/#\/admin\/institute$/)
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

/** Paste a CSV, check it, import it, download the credentials sheet and remember each username's temporary password. */
async function importPeople(page, csv) {
  await page.getByRole('tab', { name: 'Import' }).click()
  await page.getByTestId('import-text').fill(csv)
  await page.getByLabel(/Create classes named in the file/).check()
  await page.getByRole('button', { name: 'Check the file' }).click()
  await expect(page.getByTestId('import-rows')).toBeVisible()
  await expect(page.getByTestId('import-problems')).toHaveCount(0)
  await page.getByTestId('run-import').click()
  await expect(page.getByRole('heading', { name: 'Import finished' })).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-credentials').click()])
  const sheet = await readFile(await download.path(), 'utf8')
  const lines = sheet.replace(/^﻿/, '').trim().split(/\r?\n/)
  expect(lines[0]).toBe('username,full_name,role,class,temporary_password')
  for (const line of lines.slice(1)) {
    const cells = line.split(',')
    people[cells[1]] = { username: cells[0], password: cells[4] }
  }
  await page.getByRole('button', { name: 'I have saved the sheet' }).click()
}

test('the platform admin creates the first institute, its administrator, and imports a teacher and two students', async ({ browser }) => {
  const { context, page } = await fresh(browser)
  await signIn(page, ADMIN, ADMIN_PASSWORD)
  await expect(page).not.toHaveURL(/login/)
  await createInstitute(page, `Acme School ${RUN}`, ACME)

  await page.getByRole('button', { name: new RegExp(`Add an administrator to Acme School ${RUN}`) }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Email or username').fill(`head.${RUN.toLowerCase()}@acme.test`)
  await dialog.getByLabel(/Full name/).fill('Head Acme')
  await dialog.getByRole('button', { name: 'Add administrator' }).click()
  await expect(dialog.getByTestId('temporary-password')).toHaveText(/\S{10,}/)
  await dialog.getByRole('button', { name: 'Close' }).last().click()

  await manage(page, `Acme School ${RUN}`, ACME)
  await importPeople(page, 'full_name,role,username,email,existing_username,class\nTara Teacher,Teacher,,,,Grade 6A\nAsha Verma,Student,,,,Grade 6A\nRavi Kumar,Student,,,,Grade 6A\n')
  expect(['Tara Teacher', 'Asha Verma', 'Ravi Kumar'].every((n) => people[n])).toBe(true)
  expect(people['Tara Teacher'].username).toMatch(/^te_tara/)
  expect(people['Asha Verma'].username).toMatch(/^st_asha/)
  await page.getByRole('tab', { name: 'Classes' }).click()
  await expect(page.getByTestId('classes-table')).toContainText('Grade 6A')

  // importing the same file again creates nothing twice
  await page.getByRole('tab', { name: 'Import' }).click()
  await page.getByTestId('import-text').fill('full_name,role,username,email,existing_username,class\nTara Teacher,Teacher,,,,Grade 6A\nAsha Verma,Student,,,,Grade 6A\nRavi Kumar,Student,,,,Grade 6A\n')
  await page.getByRole('button', { name: 'Check the file' }).click()
  await expect(page.getByTestId('import-rows')).toContainText('Already done')
  await expect(page.getByTestId('run-import')).toBeDisabled()
  await context.close()
})

test('a second institute, and the teacher gets a student role there', async ({ browser }) => {
  const { context, page } = await fresh(browser)
  await signIn(page, ADMIN, ADMIN_PASSWORD)
  await createInstitute(page, `Beta School ${RUN}`, BETA)
  await manage(page, `Beta School ${RUN}`, BETA)
  await importPeople(page, 'full_name,role,username,email,existing_username,class\nBeta Boss,Teacher,,,,Beta Class\nBea Student,Student,,,,Beta Class\n')
  expect(people['Beta Boss'].username).toMatch(/^te_beta/)
  await page.getByRole('tab', { name: 'People' }).click()
  await page.getByRole('button', { name: 'Add a role' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Email or username').fill(people['Tara Teacher'].username)
  await dialog.getByRole('combobox').selectOption('Student')
  await dialog.getByLabel('Note').fill('Teacher at Acme, student here')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('people-table')).toContainText('Tara Teacher')
  await context.close()
})

test('the teacher changes the temporary password, sees only Acme, switches to Beta and sees only Beta as a student', async ({ browser }) => {
  const { context, page } = await fresh(browser)
  await signIn(page, people['Tara Teacher'].username, people['Tara Teacher'].password)
  // a temporary password must be replaced before anything else
  await expect(page.getByRole('heading', { name: 'Choose your own password' })).toBeVisible()
  await page.goto('/codelab#/teacher')
  await expect(page.getByRole('heading', { name: 'Choose your own password' })).toBeVisible() // nowhere else is reachable
  await page.getByLabel('Temporary or current password').fill(people['Tara Teacher'].password)
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
  await page.getByLabel('New password again').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Save and continue' }).click()
  await expect(page).toHaveURL(/#\/teacher$/)

  // Acme: the class and its two students, nothing of Beta
  await expect(page.getByTestId('institute-switcher')).toContainText(`Acme School ${RUN}`)
  await expect(page.getByTestId('institute-switcher')).toContainText('Teacher')
  await expect(page.getByRole('heading', { name: 'Grade 6A' })).toBeVisible()
  await expect(page.getByText('Asha Verma').first()).toBeVisible()
  await expect(page.getByText('Ravi Kumar').first()).toBeVisible()
  await expect(page.getByText('Bea Student')).toHaveCount(0)
  await expect(page.getByText('Beta Class')).toHaveCount(0)
  await expect(page.getByText(/@users\.codelab\.invalid/)).toHaveCount(0) // never an email, not even a made-up one

  // switch (the server checks the membership), now a student at Beta
  await page.getByTestId('institute-switcher').click()
  await expect(page.getByTestId(`institute-option-${BETA}`)).toContainText('Student')
  await page.getByTestId(`institute-option-${BETA}`).click()
  await expect(page).toHaveURL(/#\/home$/)
  await expect(page.getByTestId('institute-switcher')).toContainText(`Beta School ${RUN}`)
  await page.goto('/codelab#/teacher')
  await expect(page).not.toHaveURL(/#\/teacher$/) // not a teacher here
  const csrf = (await (await page.request.get('/api/method/codelab.api.get_session_info')).json()).message.csrf_token
  const classes = await page.request.get('/api/method/codelab.api.get_my_classes')
  expect(classes.status()).toBe(403) // the server says no, whatever the page shows

  // and back
  await page.getByTestId('institute-switcher').click()
  const refused = await page.request.post('/api/method/codelab.api.switch_institute', { headers: { 'X-Frappe-CSRF-Token': csrf }, data: { institute: 'NO-SUCH-INSTITUTE' } })
  expect(refused.status()).toBe(404)
  await page.getByTestId(`institute-option-${ACME}`).click()
  await expect(page).toHaveURL(/#\/teacher$/)
  await expect(page.getByRole('heading', { name: 'Grade 6A' })).toBeVisible()
  await context.close()
})

test('a student signs in and sees only themselves', async ({ browser }) => {
  const { context, page } = await fresh(browser)
  await signIn(page, people['Asha Verma'].username, people['Asha Verma'].password)
  await page.getByLabel('Temporary or current password').fill(people['Asha Verma'].password)
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
  await page.getByLabel('New password again').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Save and continue' }).click()
  await expect(page).toHaveURL(/#\/home$/)
  await expect(page.getByTestId('institute-chip')).toContainText('Student')
  await expect(page.getByTestId('institute-switcher')).toHaveCount(0) // one membership: nothing to switch
  await expect(page.getByText('Ravi Kumar')).toHaveCount(0)
  await expect(page.getByText('Beta')).toHaveCount(0)

  const session = (await (await page.request.get('/api/method/codelab.api.get_session')).json()).message
  expect(session.role).toBe('student')
  expect(session.institutes).toHaveLength(1)
  for (const method of ['get_my_classes', 'list_memberships', 'get_audit_log', 'list_institutes', 'get_institute_admin_overview']) {
    const res = await page.request.get(`/api/method/codelab.api.${method}`)
    expect(res.status(), method).toBe(403)
  }
  const stolen = await page.request.get('/api/method/codelab.api.get_class_overview?class_name=CLASS-00001')
  expect([403, 404]).toContain(stolen.status())
  const exportAttempt = await page.request.get('/api/method/codelab.api.export_institute_data?format=json')
  expect(exportAttempt.status()).toBe(403)
  await context.close()
})
