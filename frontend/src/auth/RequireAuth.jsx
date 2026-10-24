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
            <Spinner size={22} /> Loading…
          </p>
        </FullPage>
      )
    case 'denied':
      return (
        <FullPage>
          <h1>No access yet</h1>
          <p>
            You are signed in, but this account has not been set up for Code Lab. Ask your teacher or administrator to add you.
          </p>
          {error && <p className="auth-detail">{error}</p>}
          <Button variant="primary" onClick={logout}>Sign out</Button>
        </FullPage>
      )
    case 'error':
      return (
        <FullPage>
          <h1>We can't reach Code Lab</h1>
          <p role="alert">{error}</p>
          <Button variant="primary" onClick={refresh}>Try again</Button>
        </FullPage>
      )
    default:
      return <Outlet />
  }
}
