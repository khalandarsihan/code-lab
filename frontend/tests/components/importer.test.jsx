import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../src/i18n/index.js'

vi.mock('../../src/adapters/rosterAdapter.js', () => ({ previewRosterImport: vi.fn(), runRosterImport: vi.fn() }))
vi.mock('../../src/adapters/sessionAdapter.js', () => ({ changePassword: vi.fn() }))
const auth = { session: { fullName: 'Nadia', local: false }, logout: vi.fn(), refresh: vi.fn() }
vi.mock('../../src/auth/AuthContext.jsx', () => ({ useAuth: () => auth }))

const roster = await import('../../src/adapters/rosterAdapter.js')
const { changePassword } = await import('../../src/adapters/sessionAdapter.js')
const { default: ImportTab } = await import('../../src/institutes/ImportTab.jsx')
const { default: ChangePasswordPage, passwordProblem } = await import('../../src/pages/ChangePasswordPage.jsx')
const { ToastProvider } = await import('../../src/ui/Toast.jsx')

const counts = (over = {}) => ({ create: 2, addMembership: 0, update: 0, skip: 1, error: 0, rows: 3, classesToCreate: 0, ...over })
const row = (over = {}) => ({ line: 2, fullName: 'Asha Verma', role: 'Student', username: 'st_asha', class: 'Grade 6A', action: 'create', messages: [], ...over })
const plan = (over = {}) => ({ rows: [row(), row({ line: 3, fullName: 'عائشة الأحمد', username: 'st_student', action: 'create' }), row({ line: 4, fullName: 'Old Pupil', action: 'skip', messages: ['Already imported as st_old.'] })], problems: [], warnings: [], classesToCreate: [], counts: counts(), canImport: true, ...over })

const show = (ui) => render(<MemoryRouter><ToastProvider>{ui}</ToastProvider></MemoryRouter>)

beforeEach(async () => {
  vi.clearAllMocks()
  await i18n.changeLanguage('en')
})

describe('the import tab', () => {
  it('previews first: nothing is created until the person presses the button, and errors switch it off', async () => {
    roster.previewRosterImport.mockResolvedValueOnce(plan({ problems: ['Line 5: the role \'Pilot\' is not valid (use Student or Teacher).'], counts: counts({ error: 1 }), canImport: false }))
    show(<ImportTab />)
    expect(screen.getByRole('button', { name: 'Check the file' })).toBeDisabled()
    await userEvent.type(screen.getByTestId('import-text'), 'full_name,role{enter}A,Pilot')
    await userEvent.click(screen.getByRole('button', { name: 'Check the file' }))
    const problems = await screen.findByTestId('import-problems')
    expect(problems).toHaveTextContent('Line 5')
    expect(screen.getByTestId('run-import')).toBeDisabled()
    expect(roster.runRosterImport).not.toHaveBeenCalled()
    const rows = within(screen.getByTestId('import-rows'))
    expect(rows.getByText('Asha Verma')).toBeInTheDocument()
    expect(rows.getByText('عائشة الأحمد')).toBeInTheDocument()
    expect(rows.getByText(/Already imported as st_old/)).toBeInTheDocument()
  })

  it('editing the text throws the old preview away, so what is imported is always what was checked', async () => {
    roster.previewRosterImport.mockResolvedValue(plan())
    show(<ImportTab />)
    await userEvent.type(screen.getByTestId('import-text'), 'full_name,role')
    await userEvent.click(screen.getByRole('button', { name: 'Check the file' }))
    expect(await screen.findByTestId('import-preview')).toBeInTheDocument()
    await userEvent.type(screen.getByTestId('import-text'), 'x')
    expect(screen.queryByTestId('import-preview')).toBeNull()
  })

  it('imports, then offers the credentials as one download, and will not let the person leave before downloading', async () => {
    roster.previewRosterImport.mockResolvedValue(plan())
    roster.runRosterImport.mockResolvedValue({
      ...plan(), done: true,
      created: [{ user: 'st_asha', username: 'st_asha', fullName: 'Asha Verma', role: 'Student', class: 'Grade 6A', temporaryPassword: 'Abc23xyz45Qw' }],
    })
    const clicks = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { clicks.push(this.download) })
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    show(<ImportTab />)
    await userEvent.type(screen.getByTestId('import-text'), 'full_name,role')
    await userEvent.click(screen.getByRole('button', { name: 'Check the file' }))
    await userEvent.click(await screen.findByTestId('run-import'))
    await waitFor(() => expect(roster.runRosterImport).toHaveBeenCalledWith('full_name,role', { createClasses: false, practice: false }))
    expect(await screen.findByText('Import finished')).toBeInTheDocument()
    expect(screen.queryByText('Abc23xyz45Qw')).toBeNull() // never shown on the page: only in the file
    expect(screen.getByRole('button', { name: 'I have saved the sheet' })).toBeDisabled()
    await userEvent.click(screen.getByTestId('download-credentials'))
    expect(clicks[0]).toMatch(/^credentials-\d{4}-\d{2}-\d{2}\.csv$/)
    const blob = URL.createObjectURL.mock.calls[0][0]
    expect(await blob.text()).toContain('st_asha,Asha Verma,Student,Grade 6A,Abc23xyz45Qw')
    await userEvent.click(screen.getByRole('button', { name: 'I have saved the sheet' }))
    expect(screen.getByRole('heading', { name: 'Import people from a file' })).toBeInTheDocument()
    expect(localStorage.length).toBe(0) // nothing kept in the browser
  })

  it('the options go to the server', async () => {
    roster.previewRosterImport.mockResolvedValue(plan())
    show(<ImportTab />)
    await userEvent.type(screen.getByTestId('import-text'), 'a')
    await userEvent.click(screen.getByLabelText(/Create classes named in the file/))
    await userEvent.click(screen.getByRole('button', { name: 'Check the file' }))
    expect(roster.previewRosterImport).toHaveBeenCalledWith('a', { createClasses: true })
  })
})

describe('the change-password page', () => {
  it('checks the new password before asking the server, then changes it and refreshes the session', async () => {
    changePassword.mockResolvedValue({})
    show(<ChangePasswordPage />)
    await userEvent.type(screen.getByLabelText('Temporary or current password'), 'Temp-pass-123')
    await userEvent.type(screen.getByLabelText('New password'), 'short')
    await userEvent.type(screen.getByLabelText('New password again'), 'short')
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    expect(await screen.findByText(/at least 10 characters/)).toBeInTheDocument()
    expect(changePassword).not.toHaveBeenCalled()
    await userEvent.clear(screen.getByLabelText('New password'))
    await userEvent.clear(screen.getByLabelText('New password again'))
    await userEvent.type(screen.getByLabelText('New password'), 'A-long-new-password')
    await userEvent.type(screen.getByLabelText('New password again'), 'A-long-new-password')
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    await waitFor(() => expect(changePassword).toHaveBeenCalledWith('Temp-pass-123', 'A-long-new-password'))
    await waitFor(() => expect(auth.refresh).toHaveBeenCalled())
  })

  it('says when the temporary password was typed wrong', async () => {
    changePassword.mockRejectedValue(Object.assign(new Error('x'), { status: 401 }))
    show(<ChangePasswordPage />)
    await userEvent.type(screen.getByLabelText('Temporary or current password'), 'wrong-one-1')
    await userEvent.type(screen.getByLabelText('New password'), 'A-long-new-password')
    await userEvent.type(screen.getByLabelText('New password again'), 'A-long-new-password')
    await userEvent.click(screen.getByRole('button', { name: 'Save and continue' }))
    expect(await screen.findByText(/not the password we gave you/)).toBeInTheDocument()
  })

  it('the rules in one place', () => {
    expect(passwordProblem('', 'abcdefghijkl', 'abcdefghijkl')).toBe('changePassword.errors.old')
    expect(passwordProblem('old-pass-1', 'short', 'short')).toBe('changePassword.errors.short')
    expect(passwordProblem('oldpass1', 'oldpass1', 'oldpass1')).toBe('changePassword.errors.short')
    expect(passwordProblem('abcdefghijkl', 'abcdefghijkl', 'abcdefghijkl')).toBe('changePassword.errors.same')
    expect(passwordProblem('abcdefghijkl', 'abcdefghijkm', 'other')).toBe('changePassword.errors.mismatch')
    expect(passwordProblem('abcdefghijkl', 'abcdefghijkm', 'abcdefghijkm')).toBeNull()
  })
})
