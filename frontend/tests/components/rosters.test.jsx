import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../src/i18n/index.js'

// The screens talk to the server through two adapters; the tests give them fake answers and look at what the screens ask for.
vi.mock('../../src/adapters/rosterAdapter.js', () => ({
  listInstitutes: vi.fn(), getInstitute: vi.fn(), saveInstitute: vi.fn(), setInstituteStatus: vi.fn(), addInstituteAdmin: vi.fn(),
  getInstituteAdminOverview: vi.fn(), listMemberships: vi.fn(), saveMembership: vi.fn(), endInstituteMembership: vi.fn(), saveClass: vi.fn(),
  archiveClass: vi.fn(), getAuditLog: vi.fn(), addClassStudents: vi.fn(), removeClassStudent: vi.fn(), moveClassStudent: vi.fn(),
  uploadInstituteImage: vi.fn(), removeInstituteImage: vi.fn(), getCertificateProvider: vi.fn(), saveCertificateProvider: vi.fn(), uploadProviderSignature: vi.fn(), removeProviderSignature: vi.fn(),
  resetMemberPasswords: vi.fn(), getInstituteStudentHeatmap: vi.fn(), getInstituteStudentCell: vi.fn(), listInstituteStudents: vi.fn(), getInstituteStudentAttempts: vi.fn(), setMembershipAccess: vi.fn(), listCourseChoices: vi.fn(), setMembershipCourses: vi.fn(), searchUsers: vi.fn(),
  getRosterCandidates: vi.fn(), getClassPage: vi.fn(), exportUrl: vi.fn((format) => `/api/method/codelab.api.export_institute_data?format=${format}`),
}))
vi.mock('../../src/adapters/courseAdapter.js', () => ({ listClasses: vi.fn() }))
const auth = { session: { fullName: 'Hira', user: 'admin@x.test', role: 'admin', platformAdmin: true, institute: { name: 'A', title: 'School A' }, institutes: [], local: false }, switchInstitute: vi.fn() }
vi.mock('../../src/auth/AuthContext.jsx', () => ({ useAuth: () => auth }))

const roster = await import('../../src/adapters/rosterAdapter.js')
const { listClasses } = await import('../../src/adapters/courseAdapter.js')
const { default: InstitutesPage } = await import('../../src/institutes/InstitutesPage.jsx')
const { default: InstituteAdminPage } = await import('../../src/institutes/InstituteAdminPage.jsx')
const { default: ClassPage } = await import('../../src/institutes/ClassPage.jsx')
const { ToastProvider } = await import('../../src/ui/Toast.jsx')

const counts = { students: 12, teachers: 2, admins: 1, certificateManagers: 0, practiceStudents: 3, practiceTeachers: 0, classes: 2, practiceClasses: 0, archivedClasses: 1 }
const institute = (over = {}) => ({
  name: 'A', title: 'School A', code: 'A', status: 'Active', isDefault: false, address: '', contactName: '', contactEmail: '', contactPhone: '', plan: '',
  maxStudents: 10, maxTeachers: 0, teachersMayEditRosters: false, certificateOrganisation: 'o1', counts, warnings: ['students'], ...over,
})
const detail = (over = {}) => ({
  ...institute(), admins: [], canEditPlatformFields: true,
  branding: { title: 'School A', shortName: 'School A', taglineLine1: '', taglineLine2: '', accentPrimary: '#112233', accentSecondary: '#445566', footerText: '', signatoryName: 'A. Principal', signatoryTitle: 'Principal', idPrefix: 'SA' },
  ...over,
})
const person = (user, fullName, username = user) => ({ user, fullName, username, enabled: true })
const cls = (over = {}) => ({ name: 'C1', title: 'Grade 6A', grade: 6, academicYear: '2026-27', status: 'Active', isPractice: false, teachers: [person('t1@x.test', 'Tara Teacher', 'te_tara')], studentCount: 2, ...over })

const inApp = (ui, path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>{ui}</ToastProvider>
    </MemoryRouter>,
  )

beforeEach(async () => {
  vi.clearAllMocks()
  await i18n.changeLanguage('en')
  auth.session = { fullName: 'Hira', user: 'admin@x.test', role: 'admin', platformAdmin: true, institute: { name: 'A', title: 'School A' }, institutes: [], local: false }
})

beforeEach(() => roster.searchUsers.mockResolvedValue([]))

describe('the institutes page (platform admin)', () => {
  beforeEach(() => roster.getCertificateProvider.mockResolvedValue({ name: 'Hira Computing Systems', signatoryName: 'Khalandar Sihan', signatoryTitle: 'Lead Instructor & Program Coordinator', signatureImage: '' }))

  it('shows the certificate provider and saves a change to it', async () => {
    roster.listInstitutes.mockResolvedValue([institute()])
    roster.saveCertificateProvider.mockResolvedValue({})
    const user = userEvent.setup()
    inApp(<InstitutesPage />)
    const card = await screen.findByTestId('provider-card')
    const title = await within(card).findByLabelText('Signatory title')
    expect(title).toHaveValue('Lead Instructor & Program Coordinator')
    await user.clear(within(card).getByLabelText('Signatory name'))
    await user.type(within(card).getByLabelText('Signatory name'), 'K. Sihan')
    await user.click(within(card).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(roster.saveCertificateProvider).toHaveBeenCalledWith({ name: 'Hira Computing Systems', signatoryName: 'K. Sihan', signatoryTitle: 'Lead Instructor & Program Coordinator' }))
  })

  it('lists every institute with its usage and a plan warning, and keeps practice accounts apart', async () => {
    roster.listInstitutes.mockResolvedValue([institute(), institute({ name: 'B', title: 'School B', code: 'B', status: 'Suspended', maxStudents: 0, warnings: [], counts: { ...counts, students: 4 } })])
    inApp(<InstitutesPage />)
    const row = await screen.findByTestId('institute-row-A')
    expect(within(row).getByText('School A')).toBeInTheDocument()
    expect(within(row).getByText('12 / 10')).toBeInTheDocument()
    expect(within(row).getByText('Over plan limit')).toBeInTheDocument()
    expect(within(row).getAllByText('3').length).toBeGreaterThan(0) // practice accounts
    expect(within(screen.getByTestId('institute-row-B')).getByText('Suspended')).toBeInTheDocument()
    expect(within(screen.getByTestId('institute-row-B')).getByRole('button', { name: /Activate School B/ })).toBeInTheDocument()
  })

  it('suspends an institute through the server and says so', async () => {
    roster.listInstitutes.mockResolvedValue([institute({ warnings: [] })])
    roster.setInstituteStatus.mockResolvedValue({})
    inApp(<InstitutesPage />)
    await userEvent.click(await screen.findByRole('button', { name: /Suspend School A/ }))
    expect(roster.setInstituteStatus).toHaveBeenCalledWith('A', 'Suspended')
    expect(await screen.findByText(/School A is suspended/)).toBeInTheDocument()
  })

  it('creates an institute: checks the code, then sends the name, code, branding and signatory', async () => {
    roster.listInstitutes.mockResolvedValue([])
    roster.saveInstitute.mockResolvedValue({})
    inApp(<InstitutesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'New institute' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Afwan School')
    await userEvent.type(within(dialog).getByLabelText('Short code'), 'x')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText(/2 to 20 capital letters/)).toBeInTheDocument()
    expect(roster.saveInstitute).not.toHaveBeenCalled()
    await userEvent.clear(within(dialog).getByLabelText('Short code'))
    await userEvent.type(within(dialog).getByLabelText('Short code'), 'afwan')
    await userEvent.type(within(dialog).getByLabelText('Signatory name'), 'A. Principal')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(roster.saveInstitute).toHaveBeenCalled())
    const [data, name] = roster.saveInstitute.mock.calls[0]
    expect(name).toBeUndefined()
    expect(data).toMatchObject({ code: 'AFWAN', title: 'Afwan School' })
    expect(data.branding).toMatchObject({ signatory_name: 'A. Principal', accent_primary: '#7B27C4' })
  })

  it('adds the first administrator and shows the temporary password once', async () => {
    roster.listInstitutes.mockResolvedValue([institute({ warnings: [] })])
    roster.addInstituteAdmin.mockResolvedValue({ user: 'head@x.test', createdAccount: true, temporaryPassword: 'Abc23xyz45Qw' })
    inApp(<InstitutesPage />)
    await userEvent.click(await screen.findByRole('button', { name: /Add an administrator to School A/ }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Email or username'), 'head@x.test')
    await userEvent.type(within(dialog).getByLabelText(/Full name/), 'Head Teacher')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add administrator' }))
    expect(roster.addInstituteAdmin).toHaveBeenCalledWith('A', 'head@x.test', 'Head Teacher')
    expect(await within(dialog).findByTestId('temporary-password')).toHaveTextContent('Abc23xyz45Qw')
    expect(within(dialog).getByText(/shown once/)).toBeInTheDocument()
  })
})

describe('the institute admin page', () => {
  const overview = (classes = [cls(), cls({ name: 'C2', title: 'Old class', status: 'Archived' })]) => ({ institute: institute(), classes })
  beforeEach(() => {
    auth.session = { ...auth.session, platformAdmin: false }
    roster.getInstituteAdminOverview.mockResolvedValue(overview())
    roster.getInstitute.mockResolvedValue(detail({ canEditPlatformFields: false }))
  })

  it('shows the usage and the classes, archived ones only when asked', async () => {
    inApp(<InstituteAdminPage />)
    const table = await screen.findByTestId('classes-table')
    expect(within(table).getByText('Grade 6A')).toBeInTheDocument()
    expect(within(table).queryByText('Old class')).toBeNull()
    await userEvent.click(screen.getByLabelText('Show archived classes'))
    expect(within(screen.getByTestId('classes-table')).getByText('Old class')).toBeInTheDocument()
  })

  it('archives a class and creates one with its teacher', async () => {
    roster.archiveClass.mockResolvedValue({})
    roster.saveClass.mockResolvedValue({})
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('button', { name: /Archive Grade 6A/ }))
    expect(roster.archiveClass).toHaveBeenCalledWith('C1', true)
    await userEvent.click(screen.getByRole('button', { name: 'New class' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Give the class a title.')).toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText('Class title'), 'Grade 7B')
    await userEvent.type(within(dialog).getByLabelText('Lead teacher'), 'te_tara')
    await userEvent.click(within(dialog).getByLabelText('Practice class'))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(roster.saveClass).toHaveBeenCalled())
    expect(roster.saveClass.mock.calls[0][0]).toMatchObject({ title: 'Grade 7B', teacher: 'te_tara', is_practice: 1 })
  })

  it('lists people, ends a membership after asking, and adds a role by username', async () => {
    roster.listMemberships.mockResolvedValue([
      { name: 'M1', user: 's@x.test', fullName: 'Asha Verma', username: 'st_asha', role: 'Student', status: 'Active', active: true, isPractice: true, note: 'Intern, practice only', endDate: null },
    ])
    roster.endInstituteMembership.mockResolvedValue({})
    roster.saveMembership.mockResolvedValue({ warnings: [] })
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'People' }))
    const table = await screen.findByTestId('people-table')
    expect(within(table).getByText('st_asha')).toBeInTheDocument()
    expect(within(table).getByText('Practice')).toBeInTheDocument()
    await userEvent.click(within(table).getByRole('button', { name: /End Student for Asha Verma/ }))
    expect(roster.endInstituteMembership).not.toHaveBeenCalled() // it asks first
    await userEvent.click(screen.getByRole('button', { name: 'End membership' }))
    await waitFor(() => expect(roster.endInstituteMembership).toHaveBeenCalledWith('M1'))

    await userEvent.click(screen.getByRole('button', { name: 'Add a role' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Email or username'), 'te_tara')
    await userEvent.selectOptions(within(dialog).getByLabelText('Role'), 'Teacher')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(roster.saveMembership).toHaveBeenCalled())
    expect(roster.saveMembership.mock.calls[0][0]).toMatchObject({ user: 'te_tara', role: 'Teacher' })
  })

  it('chooses the courses of selected students, and an empty choice means every course', async () => {
    roster.listMemberships.mockResolvedValue([
      { name: 'M1', user: 'a@x.test', fullName: 'Asha Verma', username: 'st_asha', role: 'Student', status: 'Active', active: true, courses: [] },
      { name: 'M2', user: 'b@x.test', fullName: 'Ravi Kumar', username: 'st_ravi', role: 'Student', status: 'Active', active: true, courses: ['python', 'web'] },
      { name: 'M3', user: 't@x.test', fullName: 'Tara Teacher', username: 'te_tara', role: 'Teacher', status: 'Active', active: true },
    ])
    roster.listCourseChoices.mockResolvedValue([{ slug: 'python', title: 'Python Basics', gradeBand: 'Grades 6-8' }, { slug: 'web', title: 'HTML and CSS', gradeBand: '' }])
    roster.setMembershipCourses.mockResolvedValue({ changed: 2 })
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'People' }))
    const table = await screen.findByTestId('people-table')
    expect(within(table).getByText('All courses')).toBeInTheDocument()
    expect(within(table).getByText('2 courses')).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('pick-M3')) // a teacher can be ticked, but has no list of courses: the courses button counts students only
    expect(screen.getByTestId('choose-courses-selected')).toHaveTextContent('Courses for 0 selected')
    await userEvent.click(screen.getByTestId('pick-M3'))
    await userEvent.click(screen.getByTestId('pick-M1'))
    await userEvent.click(screen.getByTestId('pick-M2'))
    await userEvent.click(screen.getByTestId('choose-courses-selected'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/different courses now/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByTestId('all-courses')) // untick "All courses"
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText(/Tick at least one course/)).toBeInTheDocument()
    await userEvent.click(await within(dialog).findByTestId('course-web'))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(roster.setMembershipCourses).toHaveBeenCalledWith(['M1', 'M2'], ['web']))
  })

  it('resets passwords after asking, shows the new ones once and offers the sheet', async () => {
    roster.listMemberships.mockResolvedValue([
      { name: 'M1', user: 'a@x.test', fullName: 'Asha Verma', username: 'st_asha', role: 'Student', status: 'Active', active: true, courses: [] },
      { name: 'M9', user: 'ad@x.test', fullName: 'Head Admin', username: 'ad_head', role: 'Institute Admin', status: 'Active', active: true },
    ])
    auth.session = { ...auth.session, platformAdmin: true }
    roster.resetMemberPasswords.mockResolvedValue({ reset: [{ username: 'st_asha', fullName: 'Asha Verma', role: 'Student', temporaryPassword: 'Abcdefgh23' }] })
    const created = vi.fn(() => 'blob:x')
    globalThis.URL.createObjectURL = created
    globalThis.URL.revokeObjectURL = vi.fn()
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'People' }))
    const table = await screen.findByTestId('people-table')
    expect(within(table).queryByRole('button', { name: /Reset the password of Head Admin/ })).not.toBeNull() // platform admin in this session
    await userEvent.click(within(table).getByRole('button', { name: /Reset the password of Asha Verma/ }))
    expect(roster.resetMemberPasswords).not.toHaveBeenCalled() // it asks first
    await userEvent.click(screen.getByTestId('confirm-reset'))
    await waitFor(() => expect(roster.resetMemberPasswords).toHaveBeenCalledWith(['M1']))
    expect(await screen.findByText('Abcdefgh23')).toBeInTheDocument()
    expect(screen.getByText(/cannot be shown again/)).toBeInTheDocument()
    await userEvent.click(screen.getByTestId('download-passwords'))
    expect(created).toHaveBeenCalled()
  })

  it('an institute admin (not the platform admin) gets no reset button on administrators', async () => {
    auth.session = { ...auth.session, platformAdmin: false }
    roster.listMemberships.mockResolvedValue([
      { name: 'M9', user: 'ad@x.test', fullName: 'Head Admin', username: 'ad_head', role: 'Institute Admin', status: 'Active', active: true },
      { name: 'M1', user: 'a@x.test', fullName: 'Asha Verma', username: 'st_asha', role: 'Student', status: 'Active', active: true, courses: [] },
    ])
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'People' }))
    const table = await screen.findByTestId('people-table')
    expect(within(table).queryByRole('button', { name: /Reset the password of Head Admin/ })).toBeNull()
    expect(within(table).getByRole('button', { name: /Reset the password of Asha Verma/ })).toBeInTheDocument()
  })

  it('brings ended people back and sets or clears their last day', async () => {
    roster.listMemberships.mockResolvedValue([
      { name: 'M1', user: 'a@x.test', fullName: 'Asha Verma', username: 'st_asha', role: 'Student', status: 'Ended', active: false, courses: [] },
      { name: 'M2', user: 'b@x.test', fullName: 'Ravi Kumar', username: 'st_ravi', role: 'Student', status: 'Ended', active: false, courses: [] },
    ])
    roster.setMembershipAccess.mockResolvedValue({ changed: 2 })
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'People' }))
    await screen.findByTestId('people-table')
    await userEvent.click(screen.getByTestId('pick-all'))
    await userEvent.click(screen.getByTestId('dates-selected'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/2 of them are ended/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByTestId('save-access'))
    await waitFor(() => expect(roster.setMembershipAccess).toHaveBeenCalledWith(['M1', 'M2'], undefined))
  })

  it('lists every student of the institute, shows who is in no class, and opens the attempts of one student', async () => {
    roster.listInstituteStudents.mockResolvedValue({
      courses: [{ slug: 'python', title: 'Python Basics', accentColor: 'blue', taskCount: 10 }],
      students: [
        { user: 'st_asha', fullName: 'Asha Verma', image: null, completedTasks: 5, taskCount: 10, completionPercent: 50, courses: { python: { completedTasks: 5, percent: 50 } }, lastActive: null, classes: ['Grade 6A'], assignedCourses: [], isPractice: false },
        { user: 'st_ravi', fullName: 'Ravi Kumar', image: null, completedTasks: 0, taskCount: 10, completionPercent: 0, courses: { python: { completedTasks: 0, percent: 0 } }, lastActive: null, classes: [], assignedCourses: ['python'], isPractice: false },
      ],
    })
    roster.getInstituteStudentAttempts.mockResolvedValue([])
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Students' }))
    const table = await screen.findByTestId('students-table')
    expect(within(table).getByText('Grade 6A')).toBeInTheDocument()
    expect(within(table).getByText('No class')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByTestId('students-scope'), 'none')
    expect(within(screen.getByTestId('students-table')).queryByText('Asha Verma')).toBeNull()
    await userEvent.click(within(screen.getByTestId('students-table')).getByRole('button', { name: /Details of Ravi Kumar/ }))
    await waitFor(() => expect(roster.getInstituteStudentAttempts).toHaveBeenCalledWith('st_ravi'))
  })

  it('adds ticked students to a class and shows a student heatmap with a course picker', async () => {
    roster.listInstituteStudents.mockResolvedValue({
      courses: [{ slug: 'python', title: 'Python Basics', accentColor: 'blue', taskCount: 2 }],
      students: [{ user: 'st_ravi', fullName: 'Ravi Kumar', image: null, completedTasks: 1, taskCount: 2, completionPercent: 50, courses: { python: { completedTasks: 1, percent: 50 } }, lastActive: null, classes: [], assignedCourses: [], isPractice: false }],
    })
    roster.addClassStudents.mockResolvedValue({ added: ['st_ravi'], skipped: [] })
    roster.getInstituteStudentAttempts.mockResolvedValue([])
    roster.getInstituteStudentHeatmap.mockResolvedValue({
      course: 'python', courses: [{ slug: 'python', title: 'Python Basics' }, { slug: 'web', title: 'HTML and CSS' }], thresholds: { stuckAttempts: 5, stuckTimeMultiple: 3 },
      tasks: [{ lesson: 'l1', lessonTitle: 'Lesson 1', runtime: 'python', taskId: 't1', number: 1 }, { lesson: 'l1', lessonTitle: 'Lesson 1', runtime: 'python', taskId: 't2', number: 2 }],
      students: [{ user: 'st_ravi', fullName: 'Ravi Kumar', cells: [['passed_first', 1, 30, 0], ['not_started', 0, 0, 0]], completed: 1, completionPercent: 50, stuck: 0 }],
    })
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Students' }))
    await screen.findByTestId('students-table')
    await userEvent.click(screen.getByTestId('student-pick-st_ravi'))
    await userEvent.click(screen.getByTestId('add-to-class'))
    await userEvent.click(await screen.findByTestId('confirm-add-to-class'))
    await waitFor(() => expect(roster.addClassStudents).toHaveBeenCalledWith('C1', ['st_ravi']))

    await userEvent.click(within(screen.getByTestId('students-table')).getByRole('button', { name: /Details of Ravi Kumar/ }))
    await userEvent.click(await screen.findByRole('tab', { name: 'Heatmap' }))
    const map = await screen.findByTestId('student-heatmap')
    expect(roster.getInstituteStudentHeatmap).toHaveBeenCalledWith('st_ravi', { course: undefined })
    expect(within(map).getByText(/1 of 2 tasks passed/)).toBeInTheDocument()
    await userEvent.selectOptions(within(map).getByTestId('student-heatmap-course'), 'web')
    await waitFor(() => expect(roster.getInstituteStudentHeatmap).toHaveBeenCalledWith('st_ravi', { course: 'web' }))
  })

  it('suggests people while typing in Add a role', async () => {
    roster.listMemberships.mockResolvedValue([])
    roster.searchUsers.mockResolvedValue([{ user: 'st_rayyan', fullName: 'Rayyan', username: 'st_rayyan' }])
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'People' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Add a role' }))
    await userEvent.type(screen.getByTestId('user-input'), 'ray')
    await waitFor(() => expect(roster.searchUsers).toHaveBeenCalledWith('ray'))
    await waitFor(() => expect(screen.getByTestId('user-suggestions').querySelectorAll('option')).toHaveLength(1))
    expect(screen.getByTestId('user-suggestions').querySelector('option').value).toBe('st_rayyan')
  })

  it('settings: the institute admin sends only the look and contact fields, and the signatory is read only', async () => {
    roster.saveInstitute.mockResolvedValue({})
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Settings' }))
    const signatory = await screen.findByLabelText('Signatory name')
    expect(signatory).toHaveAttribute('readonly')
    expect(signatory).toHaveValue('A. Principal')
    await userEvent.type(screen.getByLabelText('Address'), '1 Main Road')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(roster.saveInstitute).toHaveBeenCalled())
    const [data, name] = roster.saveInstitute.mock.calls[0]
    expect(name).toBeUndefined()
    expect(data.address).toBe('1 Main Road')
    expect(data).not.toHaveProperty('title')
    expect(data).not.toHaveProperty('max_students')
    expect(data.branding).not.toHaveProperty('signatory_name')
  })

  it('activity: shows who did what, in words', async () => {
    roster.getAuditLog.mockResolvedValue([{ name: 'L1', actor: 'a@x.test', actorName: 'Hira', action: 'student moved between classes', detail: 'st_asha: C1 -> C2', at: '2026-10-28 09:30:00' }])
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Activity' }))
    const table = await screen.findByTestId('activity-table')
    expect(within(table).getByText('Hira')).toBeInTheDocument()
    expect(within(table).getByText('Student moved between classes')).toBeInTheDocument()
  })
})

describe('the class page', () => {
  const page = (over = {}) => ({
    class: { ...cls(), institute: 'A', teachers: [person('t1@x.test', 'Tara Teacher', 'te_tara')] },
    courses: [], canEditRoster: false,
    students: [
      { user: 's1@x.test', username: 'st_asha', fullName: 'Asha Verma', image: null, completionPercent: 50, lastActive: null, courses: {} },
      { user: 's2@x.test', username: 'st_ravi', fullName: 'Ravi Kumar', image: null, completionPercent: 20, lastActive: null, courses: {} },
    ],
    tests: [{ id: 'T1', title: 'Loops test', status: 'Open', startDatetime: '2026-10-28 09:00:00', endDatetime: '2026-10-28 10:00:00', published: true }],
    ...over,
  })
  const at = () =>
    inApp(
      <Routes><Route path="/teacher/class/:classId" element={<ClassPage />} /></Routes>,
      '/teacher/class/C1',
    )
  beforeEach(() => {
    auth.session = { ...auth.session, role: 'teacher', platformAdmin: false }
    listClasses.mockResolvedValue([{ name: 'C1', title: 'Grade 6A' }, { name: 'C2', title: 'Grade 6B' }])
  })

  it('shows the roster (name and username only), the tests, a class switcher, and no edit controls when the roster is locked', async () => {
    roster.getClassPage.mockResolvedValue(page())
    at()
    const table = await screen.findByTestId('roster-table')
    expect(within(table).getByText('Asha Verma')).toBeInTheDocument()
    expect(within(table).getByText('st_asha')).toBeInTheDocument()
    expect(within(table).queryByText('s1@x.test')).toBeNull() // never the email
    expect(screen.getByTestId('class-tests')).toHaveTextContent('Loops test')
    expect(screen.getByTestId('class-switcher')).toHaveValue('C1')
    expect(screen.queryByRole('button', { name: 'Add students' })).toBeNull()
    expect(screen.getByText('Only the institute administrator changes this roster.')).toBeInTheDocument()
  })

  it('when the institute allows it a teacher adds students (reasons shown for the ones refused) and removes one after asking', async () => {
    roster.getClassPage.mockResolvedValue(page({ canEditRoster: true }))
    roster.getRosterCandidates.mockResolvedValue([{ user: 's3@x.test', fullName: 'Meena Iyer', username: 'st_meena' }])
    roster.addClassStudents.mockResolvedValue({ added: ['s3@x.test'], skipped: [{ user: 'ghost', reason: 'unknown' }] })
    roster.removeClassStudent.mockResolvedValue({})
    at()
    await userEvent.click(await screen.findByRole('button', { name: 'Add students' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(await within(dialog).findByLabelText(/Meena Iyer/))
    await userEvent.type(within(dialog).getByLabelText(/Or type usernames/), 'ghost')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(roster.addClassStudents).toHaveBeenCalledWith('C1', ['s3@x.test', 'ghost']))
    expect(await within(dialog).findByText(/No such user/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1))

    await userEvent.click(screen.getByRole('button', { name: /Remove Ravi Kumar from this class/ }))
    expect(roster.removeClassStudent).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(roster.removeClassStudent).toHaveBeenCalledWith('C1', 's2@x.test'))
  })

  it('only an institute admin can move a student, and the move goes to the server', async () => {
    auth.session = { ...auth.session, role: 'admin' }
    roster.getClassPage.mockResolvedValue(page({ canEditRoster: true }))
    roster.moveClassStudent.mockResolvedValue({})
    at()
    await userEvent.click(await screen.findByRole('button', { name: /Move Asha Verma to another class/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByTestId('move-target')).toHaveValue('C2')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(roster.moveClassStudent).toHaveBeenCalledWith('s1@x.test', 'C1', 'C2'))
  })

  it('reads in Arabic too', async () => {
    await i18n.changeLanguage('ar')
    roster.getClassPage.mockResolvedValue(page())
    at()
    expect(await screen.findByText('القائمة')).toBeInTheDocument()
  })
})

describe('the export links', () => {
  it('settings offers the two downloads, as links the server checks', async () => {
    auth.session = { ...auth.session, platformAdmin: false }
    roster.getInstituteAdminOverview.mockResolvedValue({ institute: institute(), classes: [] })
    roster.getInstitute.mockResolvedValue(detail({ canEditPlatformFields: false }))
    inApp(<InstituteAdminPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Settings' }))
    expect(await screen.findByTestId('export-json')).toHaveAttribute('href', expect.stringContaining('format=json'))
    expect(screen.getByTestId('export-csv')).toHaveAttribute('href', expect.stringContaining('format=csv'))
  })
})
