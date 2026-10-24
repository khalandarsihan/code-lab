import { useAuth } from '../auth/AuthContext.jsx'
import { deskLink } from '../auth/deskLink.js'
import { usePageTitle } from '../hooks/usePageTitle.js'

// Placeholder: the real teacher home (classes and students) replaces this in the next stage.
export default function TeacherPage() {
  usePageTitle('Teacher home')
  const { session } = useAuth()
  const desk = deskLink(session)
  return (
    <div className="page">
      <h1>Hello {session.fullName}</h1>
      <p>Your classes will appear here.</p>
      {desk && <a className="ds-link" href={desk}>Open the Frappe desk</a>}
    </div>
  )
}
