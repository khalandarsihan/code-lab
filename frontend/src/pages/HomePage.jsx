import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Button from '../ui/Button.jsx'

// Placeholder: the real student home (courses, continue learning, results) replaces this in the next stage.
export default function HomePage() {
  usePageTitle('Home')
  const { session, logout } = useAuth()
  return (
    <div className="ds-app auth-fullpage">
      <div className="auth-fullpage-box">
        <h1>Hi {session.fullName}!</h1>
        <p>Ready to practise?</p>
        <Button as={Link} to="/lesson" variant="primary" size="lg">Open the lessons</Button>
        {!session.local && <Button variant="ghost" onClick={logout}>Sign out</Button>}
      </div>
    </div>
  )
}
