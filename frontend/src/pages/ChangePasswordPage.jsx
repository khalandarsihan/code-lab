import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound } from 'lucide-react'
import { changePassword } from '../adapters/sessionAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { errorText } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Alert from '../ui/Alert.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import TextField from '../ui/TextField.jsx'
import './login.css'

export const MIN_PASSWORD_LENGTH = 10

/** What is wrong with the new password, as a message key, or null. The server checks again. */
export function passwordProblem(oldPassword, newPassword, confirm) {
  if (!oldPassword) return 'changePassword.errors.old'
  if (newPassword.length < MIN_PASSWORD_LENGTH) return 'changePassword.errors.short'
  if (newPassword === oldPassword) return 'changePassword.errors.same'
  if (newPassword !== confirm) return 'changePassword.errors.mismatch'
  return null
}

/** /change-password - the only page a person with a temporary password can reach. After it they are in as usual. */
export default function ChangePasswordPage() {
  const { t } = useTranslation()
  usePageTitle(t('changePassword.title'))
  const { session, logout, refresh } = useAuth()
  const [oldPassword, setOld] = useState('')
  const [newPassword, setNew] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function submit(e) {
    e.preventDefault()
    const found = passwordProblem(oldPassword, newPassword, confirm)
    if (found) return setProblem(t(found, { min: MIN_PASSWORD_LENGTH }))
    setBusy(true)
    setProblem('')
    try {
      await changePassword(oldPassword, newPassword)
      await refresh() // the route guard then lets the person in
    } catch (err) {
      setProblem(err?.status === 401 ? t('changePassword.errors.wrongOld') : errorText(err))
      setBusy(false)
    }
  }

  return (
    <div className="ds-app auth-fullpage">
      <div className="auth-fullpage-box">
        <Card padding="lg">
          <h1><KeyRound size={26} aria-hidden="true" /> {t('changePassword.title')}</h1>
          <p>{t('changePassword.intro', { name: session.fullName })}</p>
          {problem && <Alert tone="error">{problem}</Alert>}
          <form onSubmit={submit} noValidate>
            <TextField label={t('changePassword.old')} type="password" autoComplete="current-password" value={oldPassword} onChange={(e) => setOld(e.target.value)} required />
            <TextField label={t('changePassword.new')} type="password" autoComplete="new-password" hint={t('changePassword.hint', { min: MIN_PASSWORD_LENGTH })} value={newPassword} onChange={(e) => setNew(e.target.value)} required />
            <TextField label={t('changePassword.confirm')} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            <div className="change-password-actions">
              <Button type="submit" variant="primary" loading={busy}>{t('changePassword.save')}</Button>
              <Button onClick={logout}>{t('auth.signOut')}</Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  )
}
