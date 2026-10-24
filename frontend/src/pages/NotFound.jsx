import { useTranslation } from 'react-i18next'
import { Compass } from 'lucide-react'
import { Link } from 'react-router-dom'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Button from '../ui/Button.jsx'
import EmptyState from '../ui/EmptyState.jsx'

export default function NotFound() {
  const { t } = useTranslation()
  usePageTitle(t('notFound.title'))
  return (
    <div className="page">
      <EmptyState icon={<Compass size={28} />} title={t('notFound.heading')} action={<Button as={Link} to="/" variant="primary">{t('notFound.goHome')}</Button>}>
        {t('notFound.text')}
      </EmptyState>
    </div>
  )
}
