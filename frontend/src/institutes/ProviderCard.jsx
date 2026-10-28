import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getCertificateProvider, removeProviderSignature, saveCertificateProvider, uploadProviderSignature } from '../adapters/rosterAdapter.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import Alert from '../ui/Alert.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import TextField from '../ui/TextField.jsx'
import { useToast } from '../ui/Toast.jsx'
import ImageUpload from './ImageUpload.jsx'

/** The platform admin's card: who provides the course and signs every certificate (name, signatory, signature), whichever institute issues it. */
export default function ProviderCard() {
  const { t } = useTranslation()
  const toast = useToast()
  const loaded = useAsync(getCertificateProvider)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const value = form ?? loaded.data
  const set = (key) => (e) => setForm({ ...value, [key]: e.target.value })

  async function save() {
    if (!value.name.trim() || !value.signatoryName.trim()) return setProblem(t('institutes.provider.needNames'))
    setSaving(true)
    setProblem('')
    try {
      await saveCertificateProvider({ name: value.name.trim(), signatoryName: value.signatoryName.trim(), signatoryTitle: value.signatoryTitle.trim() })
      toast.success(t('institutes.provider.saved'))
      setForm(null)
      loaded.reload()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card padding="md" className="inst-provider" data-testid="provider-card">
      <h2>{t('institutes.provider.title')}</h2>
      <p className="muted">{t('institutes.provider.intro')}</p>
      {loaded.status === 'loading' && <Skeleton height={120} />}
      {loaded.status === 'error' && <ErrorState message={errorText(loaded.error)} onRetry={loaded.reload} />}
      {value && (
        <>
          {problem && <Alert tone="error">{problem}</Alert>}
          <div className="inst-row">
            <TextField label={t('institutes.provider.name')} value={value.name} onChange={set('name')} />
            <TextField label={t('institutes.provider.signatoryName')} value={value.signatoryName} onChange={set('signatoryName')} />
            <TextField label={t('institutes.provider.signatoryTitle')} value={value.signatoryTitle} onChange={set('signatoryTitle')} />
          </div>
          <ImageUpload testId="provider-signature" label={t('institutes.provider.signature')} hint={t('institutes.image.signatureHint')} url={value.signatureImage}
            onUpload={uploadProviderSignature} onRemove={removeProviderSignature} />
          <div className="inst-actions"><Button variant="primary" loading={saving} onClick={save}>{t('common.save')}</Button></div>
        </>
      )}
    </Card>
  )
}
