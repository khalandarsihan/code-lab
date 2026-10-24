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
  usePageTitle('Sign in')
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
    const errors = validateLogin({ usr, pwd })
    setFieldErrors(errors)
    setFormError(null)
    if (errors.usr) return usrRef.current?.focus()
    if (errors.pwd) return pwdRef.current?.focus()

    setBusy(true)
    try {
      await login(usr.trim(), pwd) // on success the route guard moves us on
    } catch (err) {
      setFormError(loginErrorMessage(err))
      setBusy(false)
      pwdRef.current?.select()
    }
  }

  return (
    <div className="ds-app login">
      <aside className="login-brand" aria-hidden="true">
        <Logo inverse />
        <div className="login-brand-body">
          <h2>Learn to code, one small task at a time.</h2>
          <p>Write real Python, HTML, CSS and SQL right in your browser and see the result straight away.</p>
          <div className="login-demo">
            <div className="login-demo-bar"><span /><span /><span /></div>
            <pre>{`for i in range(1, 4):\n    print("Hello", i)`}</pre>
            <div className="login-demo-pass"><CheckCircle2 size={18} /> All checks passed</div>
          </div>
        </div>
        <p className="login-brand-foot"><Sparkles size={16} /> Practice a little every day to build your streak.</p>
      </aside>

      <main className="login-panel">
        <a className="login-back" href={links.siteHome}>
          <ArrowLeft size={16} aria-hidden="true" className="ds-icon-flip" /> Back to the home page
        </a>
        <div className="login-card">
          <Logo className="login-mobile-logo" />
          <h1>Welcome back</h1>
          <p className="login-lead">Sign in to pick up where you left off.</p>

          <form onSubmit={onSubmit} noValidate className="login-form">
            {formError && <Alert tone="error">{formError}</Alert>}
            <TextField
              label="Email or username"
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
              label="Password"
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
                  aria-label={show ? 'Hide password' : 'Show password'}
                  aria-pressed={show}
                >
                  {show ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                </button>
              }
            />
            <div className="login-forgot">
              <a href={links.passwordReset}>Forgot your password?</a>
            </div>
            <Button type="submit" variant="primary" size="lg" block loading={busy} iconEnd={<LogIn size={18} aria-hidden="true" />}>
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
          <p className="login-help">New here? Your teacher or school creates your account. There is nothing to sign up for.</p>
        </div>
      </main>
    </div>
  )
}
