import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../src/i18n/index.js'

// The switcher reads the session and asks the auth context to switch; the tests give it a session and watch what it asks for.
const auth = { session: null, switchInstitute: vi.fn() }
vi.mock('../../src/auth/AuthContext.jsx', () => ({ useAuth: () => auth }))

const { default: InstituteSwitcher, rolesText } = await import('../../src/layout/InstituteSwitcher.jsx')
const { ToastProvider } = await import('../../src/ui/Toast.jsx')

const one = { local: false, institute: { name: 'A', title: 'School A' }, institutes: [{ institute: 'A', title: 'School A', roles: ['Teacher'], active: true }] }
const two = {
  local: false,
  institute: { name: 'A', title: 'School A' },
  institutes: [
    { institute: 'A', title: 'School A', roles: ['Teacher', 'Certificate Manager'], active: true },
    { institute: 'B', title: 'School B', roles: ['Student'], active: false },
  ],
}

function show(session) {
  auth.session = session
  return render(
    <ToastProvider>
      <InstituteSwitcher />
    </ToastProvider>,
  )
}

describe('InstituteSwitcher', () => {
  beforeEach(async () => {
    auth.switchInstitute = vi.fn().mockResolvedValue({})
    await i18n.changeLanguage('en')
  })

  it('shows the institute and the role as a plain label when there is one membership', () => {
    show(one)
    expect(screen.getByTestId('institute-chip')).toHaveTextContent('School A')
    expect(screen.getByTestId('institute-chip')).toHaveTextContent('Teacher')
    expect(screen.queryByTestId('institute-switcher')).toBeNull()
  })

  it('as part of the user menu (narrow screens) it shows the same institute and lets the person switch', async () => {
    const user = userEvent.setup()
    auth.session = two
    render(<ToastProvider><InstituteSwitcher variant="menu" /></ToastProvider>)
    expect(screen.getByRole('group')).toHaveTextContent('School A')
    await user.click(screen.getByTestId('institute-menu-option-B'))
    expect(auth.switchInstitute).toHaveBeenCalledWith('B')
  })

  it('shows nothing in demo mode or without an institute', () => {
    show({ local: true, institute: null, institutes: [] })
    expect(screen.queryByTestId('institute-chip')).toBeNull()
    expect(screen.queryByTestId('institute-switcher')).toBeNull()
  })

  it('lists every institute with the roles held there and asks the server to switch', async () => {
    const user = userEvent.setup()
    show(two)
    await user.click(screen.getByTestId('institute-switcher'))
    expect(screen.getByTestId('institute-option-A')).toHaveTextContent('Teacher, Certificate manager')
    expect(screen.getByTestId('institute-option-B')).toHaveTextContent('Student')
    expect(screen.getByTestId('institute-option-A')).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByTestId('institute-option-B'))
    expect(auth.switchInstitute).toHaveBeenCalledWith('B')
  })

  it('does not call the server for the institute that is already open', async () => {
    const user = userEvent.setup()
    show(two)
    await user.click(screen.getByTestId('institute-switcher'))
    await user.click(screen.getByTestId('institute-option-A'))
    expect(auth.switchInstitute).not.toHaveBeenCalled()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('says so when the server refuses, and stays where it is', async () => {
    auth.switchInstitute = vi.fn().mockRejectedValue(new Error('That institute was not found.'))
    const user = userEvent.setup()
    show(two)
    await user.click(screen.getByTestId('institute-switcher'))
    await user.click(screen.getByTestId('institute-option-B'))
    await waitFor(() => expect(screen.getByText('That institute was not found.')).toBeInTheDocument())
    expect(screen.getByTestId('institute-switcher')).toBeEnabled()
  })

  it('closes with Escape and gives the keyboard back to the button', async () => {
    const user = userEvent.setup()
    show(two)
    await user.click(screen.getByTestId('institute-switcher'))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByTestId('institute-switcher')).toHaveFocus()
  })

  it('names the roles in Arabic too', async () => {
    await i18n.changeLanguage('ar')
    expect(rolesText(i18n.t.bind(i18n), ['Teacher', 'Student'])).toBe('معلم, طالب')
  })
})
