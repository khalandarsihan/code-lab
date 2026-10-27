import { Copy, Download, FileImage } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { certificateFileUrl, verifyLink } from '../adapters/certificateAdapter.js'
import { formatDate, formatNumber, formatPercent } from '../i18n/format.js'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import { useToast } from '../ui/Toast.jsx'
import { BAND_TONE, markText } from './certificateStatus.js'
import './certificates.css'

/** One approved certificate: a thumbnail (the PNG), its facts, and Download PDF / Download PNG / Copy verification link. */
export default function CertificateCard({ cert }) {
  const { t } = useTranslation()
  const toast = useToast()
  const link = verifyLink(cert.certificateId)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast.success(t('certificates.my.copied'))
    } catch {
      toast.error(t('certificates.my.copyFailed', { link }))
    }
  }

  return (
    <Card padding="md" className="cert-card" as="article" aria-label={cert.courseTitle}>
      <img className="cert-thumb" src={certificateFileUrl(cert.name, 'png', true)} alt={t('certificates.my.preview', { course: cert.courseTitle })} loading="lazy" />
      <h2>{cert.courseTitle}</h2>
      <p className="cert-meta">
        <Badge tone={BAND_TONE[cert.band] ?? 'neutral'}>{t(`certificates.band.${cert.band}`, { defaultValue: cert.band })}</Badge>
        <span>{markText(cert, formatNumber, formatPercent)}</span>
        <span className="muted">{t('certificates.my.completedOn', { date: formatDate(cert.completionDate) })}</span>
      </p>
      <p className="muted">
        {t('certificates.my.id')}: <bdi dir="ltr" className="cert-id">{cert.certificateId}</bdi>
      </p>
      <div className="cert-actions">
        <Button as="a" variant="primary" size="sm" href={certificateFileUrl(cert.name, 'pdf')} iconStart={<Download size={16} aria-hidden="true" />}>
          {t('certificates.my.downloadPdf')}
        </Button>
        <Button as="a" size="sm" href={certificateFileUrl(cert.name, 'png')} iconStart={<FileImage size={16} aria-hidden="true" />}>
          {t('certificates.my.downloadPng')}
        </Button>
        <Button size="sm" variant="ghost" onClick={copy} iconStart={<Copy size={16} aria-hidden="true" />}>
          {t('certificates.my.copyLink')}
        </Button>
      </div>
    </Card>
  )
}
