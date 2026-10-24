import { Link } from 'react-router-dom'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Button from '../ui/Button.jsx'

export default function NotFound() {
  usePageTitle('Page not found')
  return (
    <div className="ds-app auth-fullpage">
      <div className="auth-fullpage-box">
        <h1>We can't find that page</h1>
        <p>The link may be old or mistyped.</p>
        <Button as={Link} to="/" variant="primary">Go to your home page</Button>
      </div>
    </div>
  )
}
