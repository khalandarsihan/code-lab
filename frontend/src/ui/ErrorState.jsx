import { useTranslation } from 'react-i18next'
import { RotateCcw } from 'lucide-react'
import Alert from './Alert.jsx'
import Button from './Button.jsx'

/** Something failed to load: what happened, and a Try again button. */
export default function ErrorState({ message, onRetry, title }) {
  const { t } = useTranslation()
  return (
    <div className="ds-error-state">
      <Alert tone="error"><strong>{title ?? t('ui.couldNotLoad')}.</strong> {message}</Alert>
      {onRetry && <Button onClick={onRetry} iconStart={<RotateCcw size={16} aria-hidden="true" />}>{t('ui.tryAgain')}</Button>}
    </div>
  )
}
