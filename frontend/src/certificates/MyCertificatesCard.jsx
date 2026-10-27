import { Award } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { getMyCertificates } from '../adapters/certificateAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import { formatNumber } from '../i18n/format.js'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import './certificates.css'

/** "My certificates" on the student home. A failed or slow load never gets in the way of the rest of the page. */
export default function MyCertificatesCard() {
  const { t } = useTranslation()
  const { session } = useAuth()
  const { status, data } = useAsync(getMyCertificates)
  const count = status === 'ready' ? data.length : 0
  if (session?.local) return null // the local demo has no accounts, classes or final tests, so no certificates

  return (
    <section aria-labelledby="my-certificates">
      <div className="section-head"><h2 id="my-certificates">{t('certificates.my.cardTitle')}</h2></div>
      <Card padding="md">
        <div className="cert-home-card">
          <div>
            <p>
              <Award size={20} aria-hidden="true" />{' '}
              {status === 'loading' ? t('certificates.my.loading') : count > 0 ? t('certificates.my.count', { count, formatted: formatNumber(count) }) : t('certificates.my.cardEmpty')}
            </p>
            {count > 0 && <p className="muted">{data[0].courseTitle}</p>}
          </div>
          {count > 0 && <Button as={Link} to="/certificates" variant="primary" size="sm">{t('certificates.my.viewAll')}</Button>}
        </div>
      </Card>
    </section>
  )
}
