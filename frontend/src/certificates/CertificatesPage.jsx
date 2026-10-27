import { Award } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { getMyCertificates } from '../adapters/certificateAdapter.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import CertificateCard from './CertificateCard.jsx'
import '../pages/pages.css'
import './certificates.css'

/** /certificates - the signed-in student's own approved certificates. */
export default function CertificatesPage() {
  const { t } = useTranslation()
  usePageTitle(t('certificates.my.title'))
  const { status, data, error, reload } = useAsync(getMyCertificates)

  return (
    <div className="page">
      <header>
        <h1>{t('certificates.my.title')}</h1>
        <p className="muted">{t('certificates.my.intro')}</p>
      </header>
      {status === 'loading' && (
        <div className="cert-grid" role="status" aria-busy="true" aria-label={t('certificates.my.loading')}>
          {[0, 1].map((i) => <Card key={i} padding="md"><Skeleton height={180} /><br /><Skeleton width="60%" height={22} /></Card>)}
        </div>
      )}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && data.length === 0 && (
        <Card>
          <EmptyState
            icon={<Award size={28} />}
            title={t('certificates.my.emptyTitle')}
            action={<Button as={Link} to="/courses" variant="primary">{t('certificates.my.browse')}</Button>}
          >
            {t('certificates.my.empty')}
          </EmptyState>
        </Card>
      )}
      {status === 'ready' && data.length > 0 && (
        <div className="cert-grid">
          {data.map((cert) => <CertificateCard key={cert.name} cert={cert} />)}
        </div>
      )}
    </div>
  )
}
