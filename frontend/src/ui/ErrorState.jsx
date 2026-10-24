import { RotateCcw } from 'lucide-react'
import Alert from './Alert.jsx'
import Button from './Button.jsx'

/** Something failed to load: what happened, and a Try again button. */
export default function ErrorState({ message, onRetry, title = "We couldn't load this" }) {
  return (
    <div className="ds-error-state">
      <Alert tone="error"><strong>{title}.</strong> {message}</Alert>
      {onRetry && <Button onClick={onRetry} iconStart={<RotateCcw size={16} aria-hidden="true" />}>Try again</Button>}
    </div>
  )
}
