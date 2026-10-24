import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext.jsx'
import { decide } from './routing.js'
import Spinner from '../ui/Spinner.jsx'
import Button from '../ui/Button.jsx'

function FullPage({ children }) {
  return (
    <div className="ds-app auth-fullpage">
      <div className="auth-fullpage-box">{children}</div>
    </div>
  )
}

/**
 * The route guard. Every page sits inside it. It decides from the sign-in state and the page (see routing.js):
 * wait, show the page, send the visitor somewhere else, or explain why nothing can be shown.
 */
export default function RequireAuth() {
  const { t } = useTranslation()
  const { status, session, error, refresh, logout } = useAuth()
  const { pathname, search } = useLocation()
  const decision = decide({ status, session, pathname, search })

  switch (decision.action) {
    case 'redirect':
      return <Navigate to={decision.to} replace />
    case 'wait':
      return (
        <FullPage>
          <p role="status" className="auth-wait">
            <Spinner size={22} /> {t('auth.loading')}
          </p>
        </FullPage>
      )
    case 'denied':
      return (
        <FullPage>
          <h1>{t('auth.noAccessTitle')}</h1>
          <p>{t('auth.noAccess')}</p>
          {error && <p className="auth-detail">{error}</p>}
          <Button variant="primary" onClick={logout}>{t('auth.signOut')}</Button>
        </FullPage>
      )
    case 'error':
      return (
        <FullPage>
          <h1>{t('auth.cantReach')}</h1>
          <p role="alert">{error}</p>
          <Button variant="primary" onClick={refresh}>{t('ui.tryAgain')}</Button>
        </FullPage>
      )
    default:
      return <Outlet />
  }
}
