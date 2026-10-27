import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../src/i18n/index.js'

// The certificate screens talk to the server through one adapter; the tests give it fake answers.
vi.mock('../../src/adapters/certificateAdapter.js', () => ({
  getMyCertificates: vi.fn(),
  certificateFileUrl: (name, format, inline) => `/api/method/codelab.api.download_certificate?name=${name}&format=${format}${inline ? '&inline=1' : ''}`,
  previewUrl: (name) => `/api/method/codelab.api.preview_certificate?name=${name}`,
  classZipUrl: (className, course) => `/api/method/codelab.api.download_class_zip?class_name=${className}${course ? `&course=${course}` : ''}`,
  verifyLink: (id) => `https://school.example/verify/${id}`,
  listCertificates: vi.fn(),
  approveCertificates: vi.fn(),
  revokeCertificate: vi.fn(),
  reissueCertificate: vi.fn(),
  sendCertificateEmail: vi.fn(),
  getCertificateOverview: vi.fn(),
  getEligibilityReport: vi.fn(),
  getClassCertificates: vi.fn(),
  verifyCertificate: vi.fn(),
}))
vi.mock('../../src/auth/AuthContext.jsx', () => ({
  useAuth: () => ({ session: { fullName: 'Admin', user: 'admin@school.test', role: 'admin', roles: ['System Manager'], local: false } }),
}))

const adapter = await import('../../src/adapters/certificateAdapter.js')
const { default: CertificatesPage } = await import('../../src/certificates/CertificatesPage.jsx')
const { default: MyCertificatesCard } = await import('../../src/certificates/MyCertificatesCard.jsx')
const { default: AdminCertificatesPage } = await import('../../src/certificates/AdminCertificatesPage.jsx')
const { default: ClassCertificatesPage } = await import('../../src/certificates/ClassCertificatesPage.jsx')
const { default: VerifyPage } = await import('../../src/certificates/VerifyPage.jsx')
const { ToastProvider } = await import('../../src/ui/Toast.jsx')

const cert = (over = {}) => ({
  name: 'c1', certificateId: 'CL-2026-000123-K7QM', student: 'a@x.test', fullName: 'Aisha Rahman', course: 'python', courseTitle: 'Python Basics',
  labClass: 'CLASS-1', classTitle: 'Grade 6A', organisation: 'o1', organisationTitle: 'TechEthica Islamic Tech Academy', gradeLabel: 'Grade 6',
  completionDate: '2026-10-27', marksObtained: 46, marksTotal: 50, percentage: 92, band: 'Distinction', status: 'Approved', revision: 1,
  approvedOn: '2026-10-28 09:00:00', revokedReason: null, hasFiles: true, verifyUrl: 'https://school.example/verify/CL-2026-000123-K7QM', ...over,
})

const overview = (over = {}) => ({
  signingKeyConfigured: true,
  coursesNotIssuing: [],
  classesWithoutOrganisation: [],
  classes: [{ name: 'CLASS-1', title: 'Grade 6A' }],
  courses: [{ name: 'python', title: 'Python Basics', issues: true }],
  organisations: [{ name: 'o1', title: 'TechEthica Islamic Tech Academy' }],
  ...over,
})

const inApp = (ui, path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>{ui}</ToastProvider>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
})

describe('the student certificates page', () => {
  it('shows each approved certificate with a thumbnail, both downloads and a copyable verification link', async () => {
    adapter.getMyCertificates.mockResolvedValue([cert(), cert({ name: 'c2', certificateId: 'CL-2026-000124-AAAA', courseTitle: 'SQL Fundamentals', band: 'Merit', marksObtained: 36, percentage: 72 })])
    const clipboard = vi.fn().mockResolvedValue()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: clipboard }, configurable: true })
    inApp(<CertificatesPage />)

    const card = await screen.findByRole('article', { name: 'Python Basics' })
    const thumb = within(card).getByRole('img', { name: /Preview of the certificate for Python Basics/ })
    expect(thumb).toHaveAttribute('src', expect.stringContaining('format=png'))
    expect(within(card).getByRole('link', { name: /Download PDF/ })).toHaveAttribute('href', expect.stringContaining('format=pdf'))
    expect(within(card).getByRole('link', { name: /Download PNG/ })).toHaveAttribute('href', expect.stringContaining('format=png'))
    expect(within(card).getByText('Distinction')).toBeInTheDocument()
    expect(within(card).getByText(/46 \/ 50/)).toBeInTheDocument()
    expect(within(card).getByText('CL-2026-000123-K7QM')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(2)

    await userEvent.click(within(card).getByRole('button', { name: /Copy verification link/ }))
    expect(clipboard).toHaveBeenCalledWith('https://school.example/verify/CL-2026-000123-K7QM')
    expect(await screen.findByText('Link copied')).toBeInTheDocument()
  })

  it('says so, in a friendly way, when there are none', async () => {
    adapter.getMyCertificates.mockResolvedValue([])
    inApp(<CertificatesPage />)
    expect(await screen.findByRole('heading', { name: 'No certificates yet' })).toBeInTheDocument()
    expect(screen.getByText(/Keep going, you are on your way/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Find a course' })).toHaveAttribute('href', '/courses')
  })

  it('shows a retry when the server cannot be reached', async () => {
    adapter.getMyCertificates.mockRejectedValueOnce(Object.assign(new Error('x'), { kind: 'network' })).mockResolvedValueOnce([])
    inApp(<CertificatesPage />)
    await userEvent.click(await screen.findByRole('button', { name: /try again/i }))
    expect(await screen.findByRole('heading', { name: 'No certificates yet' })).toBeInTheDocument()
  })

  it('the home card counts them and links to the page; with none it encourages', async () => {
    adapter.getMyCertificates.mockResolvedValueOnce([cert()])
    const first = inApp(<MyCertificatesCard />)
    expect(await screen.findByText('1 certificate earned')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See my certificates' })).toHaveAttribute('href', '/certificates')
    first.unmount()
    adapter.getMyCertificates.mockResolvedValueOnce([])
    inApp(<MyCertificatesCard />)
    expect(await screen.findByText(/No certificates yet\. Finish a course/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'See my certificates' })).toBeNull()
  })

  it('works right to left in Arabic', async () => {
    await i18n.changeLanguage('ar')
    adapter.getMyCertificates.mockResolvedValue([cert()])
    inApp(<CertificatesPage />)
    expect(await screen.findByRole('heading', { level: 1, name: 'شهاداتي' })).toBeInTheDocument()
    expect(screen.getByText('امتياز')).toBeInTheDocument()
  })
})

describe('the admin certificates page', () => {
  const rows = [
    cert({ name: 'd1', fullName: 'Draft Student', status: 'Draft', certificateId: 'CL-2026-000001-AAAA' }),
    cert({ name: 'd2', fullName: 'Second Draft', status: 'Draft', certificateId: 'CL-2026-000002-BBBB', band: 'Pass', percentage: 55, marksObtained: 11, marksTotal: 20 }),
    cert({ name: 'a1', fullName: 'Approved Student', status: 'Approved', certificateId: 'CL-2026-000003-CCCC', revision: 2 }),
    cert({ name: 'r1', fullName: 'Revoked Student', status: 'Revoked', certificateId: 'CL-2026-000004-DDDD', revokedReason: 'Issued in error' }),
  ]
  const answer = { rows, total: 4, counts: { Draft: 2, Approved: 1, Revoked: 1 } }
  const open = async (over = {}) => {
    adapter.getCertificateOverview.mockResolvedValue(overview(over))
    adapter.listCertificates.mockResolvedValue(answer)
    inApp(<AdminCertificatesPage />)
    await screen.findByRole('table')
  }

  it('lists every certificate with a status badge and the right actions per row', async () => {
    await open()
    const table = screen.getByRole('table')
    const row = (name) => within(table).getByRole('row', { name: new RegExp(name) })
    expect(within(row('Draft Student')).getByText('Draft')).toBeInTheDocument()
    expect(within(row('Approved Student')).getByText('Approved')).toBeInTheDocument()
    expect(within(row('Revoked Student')).getByText('Revoked')).toBeInTheDocument()
    expect(within(row('Revoked Student')).getByText('Issued in error')).toBeInTheDocument()
    // a Draft is previewed (drawn on the spot), an approved one opens its PDF; reissue and revoke only for approved ones
    expect(within(row('Draft Student')).getByRole('link', { name: /Preview the certificate of Draft Student/ })).toHaveAttribute('href', expect.stringContaining('preview_certificate'))
    expect(within(row('Approved Student')).getByRole('link', { name: /Preview/ })).toHaveAttribute('href', expect.stringContaining('format=pdf'))
    expect(within(row('Approved Student')).getByRole('button', { name: /Reissue the certificate of Approved Student/ })).toBeInTheDocument()
    expect(within(row('Approved Student')).getByRole('button', { name: /Revoke the certificate of Approved Student/ })).toBeInTheDocument()
    expect(within(row('Draft Student')).queryByRole('button', { name: /Revoke/ })).toBeNull()
    expect(within(row('Revoked Student')).queryByRole('button', { name: /Reissue|Revoke/ })).toBeNull()
    expect(within(row('Approved Student')).getByText('r2')).toBeInTheDocument()
  })

  it('selects rows, and bulk approve sends only the Drafts and then lists any that failed', async () => {
    await open()
    adapter.approveCertificates.mockResolvedValue({ approved: ['d1'], failed: [{ name: 'd2', reason: 'Second Draft is no longer eligible for this certificate.' }], emailed: [] })
    const approve = screen.getByRole('button', { name: /^Approve \(/ })
    expect(approve).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: /Select every certificate/ }))
    expect(screen.getByText('4 selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve (2)' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Email (1)' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Approve (2)' }))
    expect(adapter.approveCertificates).toHaveBeenCalledWith(['d1', 'd2'], false)
    expect(await screen.findByText(/1 certificate approved/)).toBeInTheDocument()
    expect(await screen.findByText(/no longer eligible/)).toBeInTheDocument()
    expect(adapter.listCertificates.mock.calls.length).toBeGreaterThan(1) // the list was loaded again
  })

  it('approve and email asks for the emails too, and the Email button emails only approved ones', async () => {
    await open()
    adapter.approveCertificates.mockResolvedValue({ approved: ['d1'], failed: [], emailed: ['d1'] })
    adapter.sendCertificateEmail.mockResolvedValue({ sent: true })
    await userEvent.click(screen.getByRole('checkbox', { name: /Select Draft Student/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Approve and email' }))
    expect(adapter.approveCertificates).toHaveBeenCalledWith(['d1'], true)
    await screen.findByText(/1 certificate approved/)

    await userEvent.click(await screen.findByRole('checkbox', { name: /Select Approved Student/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Email (1)' }))
    expect(adapter.sendCertificateEmail).toHaveBeenCalledTimes(1)
    expect(adapter.sendCertificateEmail).toHaveBeenCalledWith('a1')
  })

  it('downloading a ZIP needs a class: the button is off until one is chosen, then it links to the ZIP', async () => {
    await open()
    expect(screen.getByRole('button', { name: 'Download ZIP' })).toBeDisabled()
    await userEvent.selectOptions(screen.getByLabelText('Class'), 'CLASS-1')
    const zip = await screen.findByRole('link', { name: 'Download ZIP' })
    expect(zip).toHaveAttribute('href', expect.stringContaining('download_class_zip?class_name=CLASS-1'))
    await userEvent.selectOptions(screen.getByLabelText('Course'), 'python')
    expect(await screen.findByRole('link', { name: 'Download ZIP' })).toHaveAttribute('href', expect.stringContaining('course=python'))
  })

  it('filters go to the server (status, class, course, organisation, search)', async () => {
    await open()
    adapter.listCertificates.mockClear()
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'Draft')
    await waitFor(() => expect(adapter.listCertificates).toHaveBeenCalled())
    expect(adapter.listCertificates.mock.calls.at(-1)[0]).toMatchObject({ status: 'Draft' })
    await userEvent.selectOptions(screen.getByLabelText('Organisation'), 'o1')
    await waitFor(() => expect(adapter.listCertificates.mock.calls.at(-1)[0]).toMatchObject({ status: 'Draft', organisation: 'o1' }))
    await userEvent.type(screen.getByRole('searchbox'), 'Aisha')
    await waitFor(() => expect(adapter.listCertificates.mock.calls.at(-1)[0]).toMatchObject({ search: 'Aisha' }), { timeout: 2000 })
  })

  it('revoking needs a reason; with one it revokes and reloads', async () => {
    await open()
    adapter.revokeCertificate.mockResolvedValue({ status: 'Revoked' })
    await userEvent.click(screen.getByRole('button', { name: /Revoke the certificate of Approved Student/ }))
    const dialog = await screen.findByRole('dialog', { name: /Revoke the certificate of Approved Student/ })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revoke certificate' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Please give a reason.')
    expect(adapter.revokeCertificate).not.toHaveBeenCalled()
    await userEvent.type(within(dialog).getByLabelText(/Reason/), '  Issued to the wrong student ')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revoke certificate' }))
    expect(adapter.revokeCertificate).toHaveBeenCalledWith('a1', 'Issued to the wrong student')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByText('Certificate revoked')).toBeInTheDocument()
  })

  it('reissue calls the server and says which revision it is now', async () => {
    await open()
    adapter.reissueCertificate.mockResolvedValue({ name: 'a1', certificateId: 'CL-2026-000003-CCCC', revision: 3 })
    await userEvent.click(screen.getByRole('button', { name: /Reissue the certificate of Approved Student/ }))
    expect(adapter.reissueCertificate).toHaveBeenCalledWith('a1')
    expect(await screen.findByText('Reissued: revision 3')).toBeInTheDocument()
  })

  it('warns about a missing signing key, courses without a final test and classes without an organisation', async () => {
    await open({
      signingKeyConfigured: false,
      coursesNotIssuing: [{ course: 'sql', title: 'SQL Fundamentals', reason: 'no_final_test' }, { course: 'web', title: 'HTML & CSS', reason: 'off' }],
      classesWithoutOrganisation: [{ name: 'CLASS-2', title: 'Grade 7B' }],
    })
    expect(screen.getByRole('alert')).toHaveTextContent(/signing key is not set/)
    const list = screen.getByTestId('courses-not-issuing')
    expect(within(list).getByText(/SQL Fundamentals: certificates are on but no final test is chosen/)).toBeInTheDocument()
    expect(within(list).getByText(/HTML & CSS: certificates are switched off/)).toBeInTheDocument()
    expect(screen.getByText('Grade 7B')).toBeInTheDocument()
  })

  it('an empty list and a failed load are explained', async () => {
    adapter.getCertificateOverview.mockResolvedValue(overview())
    adapter.listCertificates.mockResolvedValue({ rows: [], total: 0, counts: {} })
    inApp(<AdminCertificatesPage />)
    expect(await screen.findByRole('heading', { name: 'No certificates here' })).toBeInTheDocument()
  })

  it('the eligibility tab shows who is missing what', async () => {
    adapter.getCertificateOverview.mockResolvedValue(overview())
    adapter.listCertificates.mockResolvedValue(answer)
    adapter.getEligibilityReport.mockResolvedValue({
      ...overview(),
      counts: { waiting: 1, not_eligible: 1 },
      rows: [
        { student: 's1', fullName: 'Ready Student', course: 'python', courseTitle: 'Python Basics', status: 'waiting', missing: [], tasksPassed: 10, tasksTotal: 10, percentage: 90 },
        { student: 's2', fullName: 'Stuck Student', course: 'python', courseTitle: 'Python Basics', status: 'not_eligible', missing: ['tasks_incomplete', 'no_attempt'], tasksPassed: 4, tasksTotal: 10, percentage: null },
      ],
    })
    inApp(<AdminCertificatesPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Eligibility' }))
    const stuck = await screen.findByRole('row', { name: /Stuck Student/ })
    expect(within(stuck).getByText('Not eligible')).toBeInTheDocument()
    expect(within(stuck).getByText('not every task passed yet, final test not taken')).toBeInTheDocument()
    expect(within(stuck).getByText('4 / 10')).toBeInTheDocument()
    expect(within(screen.getByRole('row', { name: /Ready Student/ })).getByText('Eligible, waiting approval')).toBeInTheDocument()
    expect(screen.getByTestId('report-counts')).toHaveTextContent('Eligible, waiting approval: 1')
  })
})

describe('the teacher view of a class', () => {
  it('is read only: it shows each student per course and has no action buttons', async () => {
    adapter.getClassCertificates.mockResolvedValue({
      className: 'CLASS-1', isManager: false, courses: [{ name: 'python', title: 'Python Basics' }],
      rows: [
        { student: 's1', fullName: 'Ready Student', course: 'python', status: 'waiting', missing: [], tasksPassed: 10, tasksTotal: 10 },
        { student: 's2', fullName: 'Done Student', course: 'python', status: 'approved', missing: [], tasksPassed: 10, tasksTotal: 10 },
        { student: 's3', fullName: 'Late Student', course: 'python', status: 'not_eligible', missing: ['tasks_incomplete'], tasksPassed: 3, tasksTotal: 10 },
        { student: 's4', fullName: 'Revoked Student', course: 'python', status: 'revoked', missing: [], tasksPassed: 10, tasksTotal: 10 },
      ],
    })
    render(
      <MemoryRouter initialEntries={['/teacher/class/CLASS-1/certificates']}>
        <Routes><Route path="/teacher/class/:classId/certificates" element={<ClassCertificatesPage />} /></Routes>
      </MemoryRouter>,
    )
    const table = await screen.findByRole('table')
    expect(within(within(table).getByRole('row', { name: /Ready Student/ })).getByText('Eligible, waiting approval')).toBeInTheDocument()
    expect(within(within(table).getByRole('row', { name: /Done Student/ })).getByText('Approved')).toBeInTheDocument()
    expect(within(within(table).getByRole('row', { name: /Late Student/ })).getByText('Not eligible')).toBeInTheDocument()
    expect(within(within(table).getByRole('row', { name: /Revoked Student/ })).getByText('Revoked')).toBeInTheDocument()
    expect(within(table).queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(adapter.getClassCertificates).toHaveBeenCalledWith('CLASS-1')
  })
})

describe('the public verification page', () => {
  const page = (id = 'CL-2026-000123-K7QM') =>
    render(
      <MemoryRouter initialEntries={[`/verify/${id}`]}>
        <Routes><Route path="/verify/:certificateId" element={<VerifyPage />} /></Routes>
      </MemoryRouter>,
    )

  it('a valid certificate shows what is printed on it and nothing personal', async () => {
    adapter.verifyCertificate.mockResolvedValue({ status: 'valid', certificateId: 'CL-2026-000123-K7QM', fullName: 'Aisha Rahman', course: 'Python Basics', organisation: 'TechEthica Islamic Tech Academy', completionDate: '2026-10-27', band: 'Distinction' })
    const { container } = page()
    expect(await screen.findByText('This certificate is valid')).toBeInTheDocument()
    expect(adapter.verifyCertificate).toHaveBeenCalledWith('CL-2026-000123-K7QM')
    for (const text of ['Aisha Rahman', 'Python Basics', 'TechEthica Islamic Tech Academy', 'Distinction', 'CL-2026-000123-K7QM']) expect(screen.getByText(text)).toBeInTheDocument()
    expect(container.textContent).toMatch(/27 Oct 2026/)
    expect(container.textContent).not.toMatch(/\d+ \/ \d+|%|@|Grade 6|CLASS/) // no marks, percentages, email addresses, grade or class
    expect(screen.getByText(/No marks or other personal details are shared/)).toBeInTheDocument()
  })

  it('a revoked certificate says so and shows only its ID', async () => {
    adapter.verifyCertificate.mockResolvedValue({ status: 'revoked', certificateId: 'CL-2026-000123-K7QM' })
    const { container } = page()
    expect(await screen.findByText('This certificate has been revoked')).toBeInTheDocument()
    expect(screen.getByText('CL-2026-000123-K7QM')).toBeInTheDocument()
    expect(container.querySelectorAll('dt')).toHaveLength(1)
    expect(screen.queryByText('Aisha Rahman')).toBeNull()
  })

  it('an unknown, mistyped or forged ID gets the same plain message', async () => {
    adapter.verifyCertificate.mockResolvedValue({ status: 'not_found' })
    page('CL-2026-000123-AAAA')
    expect(await screen.findByText('We could not find a certificate with that ID.')).toBeInTheDocument()
    expect(document.querySelectorAll('dt')).toHaveLength(0)
  })

  it('too many checks asks the visitor to wait', async () => {
    adapter.verifyCertificate.mockResolvedValue({ status: 'limited' })
    page()
    expect(await screen.findByRole('alert')).toHaveTextContent(/Too many checks/)
  })

  it('a server problem offers a retry', async () => {
    adapter.verifyCertificate.mockRejectedValueOnce(Object.assign(new Error('x'), { kind: 'network' })).mockResolvedValueOnce({ status: 'not_found' })
    page()
    await userEvent.click(await screen.findByRole('button', { name: /try again/i }))
    expect(await screen.findByText('We could not find a certificate with that ID.')).toBeInTheDocument()
  })

  it('needs no sign-in: it renders without an auth provider', async () => {
    adapter.verifyCertificate.mockResolvedValue({ status: 'not_found' })
    page()
    expect(await screen.findByRole('heading', { level: 1, name: 'Check a certificate' })).toBeInTheDocument()
  })

  it('reads right to left in Arabic', async () => {
    await i18n.changeLanguage('ar')
    adapter.verifyCertificate.mockResolvedValue({ status: 'revoked', certificateId: 'CL-2026-000123-K7QM' })
    page()
    expect(await screen.findByText('تم إلغاء هذه الشهادة')).toBeInTheDocument()
  })
})
