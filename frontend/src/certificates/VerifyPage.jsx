import { BadgeCheck, ShieldAlert, ShieldX } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'
import { verifyCertificate } from '../adapters/certificateAdapter.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatDate } from '../i18n/format.js'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import { BAND_TONE } from './certificateStatus.js'
import './certificates.css'

/**
 * /verify/<certificate ID>: the public check, for anyone, no sign-in. It shows whether the certificate is valid or revoked and, for a valid
 * one, only what is printed on it (name, course, organisation, date, ID, result). Never marks, class or contact details: the server does not send them.
 * An ID that does not exist, is mistyped or is forged all get the same "not found" message.
 */
export default function VerifyPage() {
  const { certificateId } = useParams()
  const { t } = useTranslation()
  usePageTitle(t('certificates.verify.title'))
  const { status, data, error, reload } = useAsync(() => verifyCertificate(certificateId), [certificateId])

  return (
    <div className="ds-app verify-page">
      <Card padding="lg" className="verify-card" as="main" aria-live="polite">
        <h1>{t('certificates.verify.title')}</h1>
        {status === 'loading' && <div role="status" aria-label={t('certificates.verify.checking')} aria-busy="true"><Skeleton height={24} width="60%" /><br /><Skeleton height={80} /></div>}
        {status === 'error' && (
          <>
            <p role="alert">{errorText(error)}</p>
            <Button variant="primary" onClick={reload}>{t('ui.tryAgain')}</Button>
          </>
        )}
        {status === 'ready' && data.status === 'valid' && <Valid data={data} />}
        {status === 'ready' && data.status === 'revoked' && <Revoked data={data} />}
        {status === 'ready' && data.status === 'not_found' && <NotFound />}
        {status === 'ready' && data.status === 'limited' && (
          <p role="alert"><ShieldAlert size={20} aria-hidden="true" /> {t('certificates.verify.limited')}</p>
        )}
        <p className="verify-note">{t('certificates.verify.privacy')}</p>
      </Card>
    </div>
  )
}

function Valid({ data }) {
  const { t } = useTranslation()
  return (
    <>
      <p className="verify-status" role="status"><BadgeCheck size={26} aria-hidden="true" /> {t('certificates.verify.valid')}</p>
      <dl>
        <div><dt>{t('certificates.verify.name')}</dt><dd>{data.fullName}</dd></div>
        <div><dt>{t('certificates.verify.course')}</dt><dd>{data.course}</dd></div>
        <div><dt>{t('certificates.verify.organisation')}</dt><dd>{data.organisation}</dd></div>
        <div><dt>{t('certificates.verify.completed')}</dt><dd>{data.completionDate ? formatDate(data.completionDate) : '—'}</dd></div>
        <div><dt>{t('certificates.verify.result')}</dt><dd><Badge tone={BAND_TONE[data.band] ?? 'neutral'}>{t(`certificates.band.${data.band}`, { defaultValue: data.band })}</Badge></dd></div>
        <div><dt>{t('certificates.verify.id')}</dt><dd><bdi dir="ltr" className="cert-id">{data.certificateId}</bdi></dd></div>
      </dl>
    </>
  )
}

function Revoked({ data }) {
  const { t } = useTranslation()
  return (
    <>
      <p className="verify-status" role="status"><ShieldX size={26} aria-hidden="true" /> {t('certificates.verify.revoked')}</p>
      <dl>
        <div><dt>{t('certificates.verify.id')}</dt><dd><bdi dir="ltr" className="cert-id">{data.certificateId}</bdi></dd></div>
      </dl>
    </>
  )
}

function NotFound() {
  const { t } = useTranslation()
  return (
    <p className="verify-status" role="status"><ShieldAlert size={26} aria-hidden="true" /> {t('certificates.verify.notFound')}</p>
  )
}
