import { useAuth } from '../auth/AuthContext.jsx'
import { deskLink } from '../auth/deskLink.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Button from '../ui/Button.jsx'

// Placeholder: the real teacher home (classes and students) replaces this in a later stage.
export default function TeacherPage() {
  usePageTitle('Teacher home')
  const { session, logout } = useAuth()
  const desk = deskLink(session)
  return (
    <div className="ds-app auth-fullpage">
      <div className="auth-fullpage-box">
        <h1>Hello {session.fullName}</h1>
        <p>Your classes will appear here.</p>
        {desk && <a className="ds-link" href={desk}>Open the Frappe desk</a>}
        <Button variant="ghost" onClick={logout}>Sign out</Button>
      </div>
    </div>
  )
}
