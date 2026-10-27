import { useTranslation } from 'react-i18next'
import LanguageSwitcher from '../i18n/LanguageSwitcher.jsx'
import ThemeToggle from '../prefs/ThemeToggle.jsx'
import { useRef, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, LogIn, Sparkles, CheckCircle2 } from 'lucide-react'
import { useAuth } from '../auth/AuthContext.jsx'
import { loginErrorMessage, validateLogin } from '../auth/loginErrors.js'
import { links } from '../adapters/sessionAdapter.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Alert from '../ui/Alert.jsx'
import Button from '../ui/Button.jsx'
import Logo from '../ui/Logo.jsx'
import TextField from '../ui/TextField.jsx'
import './login.css'

export default function LoginPage() {
  const { t } = useTranslation()
  usePageTitle(t('login.title'))
  const { login } = useAuth()
  const [usr, setUsr] = useState('')
  const [pwd, setPwd] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const usrRef = useRef(null)
  const pwdRef = useRef(null)

  async function onSubmit(e) {
    e.preventDefault()
    if (busy) return
    const errors = validateLogin({ usr, pwd }, t)
    setFieldErrors(errors)
    setFormError(null)
    if (errors.usr) return usrRef.current?.focus()
    if (errors.pwd) return pwdRef.current?.focus()

    setBusy(true)
    try {
      await login(usr.trim(), pwd) // on success the route guard moves us on
    } catch (err) {
      setFormError(loginErrorMessage(err, t))
      setBusy(false)
      pwdRef.current?.select()
    }
  }

  return (
    <div className="ds-app login">
      <aside className="login-brand" aria-hidden="true">
        <Logo inverse />
        <div className="login-brand-body">
          <h2>{t('login.brandHeading')}</h2>
          <p>{t('login.brandText')}</p>
          <div className="login-demo">
            <div className="login-demo-bar"><span /><span /><span /></div>
            <pre>{`for i in range(1, 4):\n    print("Hello", i)`}</pre>
            <div className="login-demo-pass"><CheckCircle2 size={18} /> {t('login.demoPass')}</div>
          </div>
        </div>
        <p className="login-brand-foot"><Sparkles size={16} /> {t('login.brandFoot')}</p>
      </aside>

      <main className="login-panel">
        <a className="login-back" href={links.siteHome}>
          <ArrowLeft size={16} aria-hidden="true" className="ds-icon-flip" /> {t('login.back')}
        </a>
        <div className="login-card">
          <Logo className="login-mobile-logo" />
          <div className="login-lang"><LanguageSwitcher /><ThemeToggle /></div>
          <h1>{t('login.welcome')}</h1>
          <p className="login-lead">{t('login.lead')}</p>

          <form onSubmit={onSubmit} noValidate className="login-form">
            {formError && <Alert tone="error">{formError}</Alert>}
            <TextField
              label={t('login.user')}
              name="username"
              type="text"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              value={usr}
              onChange={(e) => setUsr(e.target.value)}
              error={fieldErrors.usr}
              inputRef={usrRef}
            />
            <TextField
              label={t('login.password')}
              name="password"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              value={pwd}
              onChange={(e) => setPwd(e.target.value)}
              error={fieldErrors.pwd}
              inputRef={pwdRef}
              end={
                <button
                  type="button"
                  className="ds-icon-button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? t('login.hide') : t('login.show')}
                  aria-pressed={show}
                >
                  {show ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                </button>
              }
            />
            <div className="login-forgot">
              <a href={links.passwordReset}>{t('login.forgot')}</a>
            </div>
            <Button type="submit" variant="primary" size="lg" block loading={busy} iconEnd={<LogIn size={18} aria-hidden="true" />}>
              {busy ? t('login.submitting') : t('login.submit')}
            </Button>
          </form>
          <p className="login-help">{t('login.help')}</p>
        </div>
      </main>
    </div>
  )
}
