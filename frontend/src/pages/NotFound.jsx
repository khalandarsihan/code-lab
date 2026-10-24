import { Compass } from 'lucide-react'
import { Link } from 'react-router-dom'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Button from '../ui/Button.jsx'
import EmptyState from '../ui/EmptyState.jsx'

export default function NotFound() {
  usePageTitle('Page not found')
  return (
    <div className="page">
      <EmptyState icon={<Compass size={28} />} title="We can't find that page" action={<Button as={Link} to="/" variant="primary">Go to your home page</Button>}>
        The link may be old or mistyped.
      </EmptyState>
    </div>
  )
}
