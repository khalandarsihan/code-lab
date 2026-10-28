import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { exportUrl, saveInstitute } from '../adapters/rosterAdapter.js'
import { errorText } from '../hooks/useAsync.js'
import Alert from '../ui/Alert.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import { useToast } from '../ui/Toast.jsx'
import { formFromInstitute, payloadFromForm, validateInstituteForm } from './forms.js'
import InstituteForm from './InstituteForm.jsx'

/** The institute admin's own settings: contact details and the look of the certificates. The signatory, prefix, plan and status are shown, read only. */
export default function SettingsTab({ detail, onSaved }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const value = form ?? (detail.data ? formFromInstitute(detail.data) : null)

  async function save() {
    const found = validateInstituteForm(value, { platform: false })
    setErrors(found)
    if (Object.keys(found).length) return
    setSaving(true)
    setProblem('')
    try {
      await saveInstitute(payloadFromForm(value, { platform: false }))
      toast.success(t('institutes.saved'))
      setForm(null)
      onSaved()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  if (detail.status === 'error') return <ErrorState message={errorText(detail.error)} onRetry={detail.reload} />
  if (!value) return <Card padding="md"><Skeleton height={200} /></Card>
  return (
    <Card padding="md">
      {problem && <Alert tone="error">{problem}</Alert>}
      <InstituteForm value={value} onChange={setForm} errors={errors} platform={false} />
      <div className="inst-actions"><Button variant="primary" loading={saving} onClick={save}>{t('common.save')}</Button></div>
      <section aria-labelledby="export-title" className="inst-export">
        <h2 id="export-title">{t('instituteAdmin.export.title')}</h2>
        <p className="muted">{t('instituteAdmin.export.text')}</p>
        <div className="inst-actions">
          <a className="ds-btn ds-btn-secondary ds-btn-md" href={exportUrl('json')} download data-testid="export-json">{t('instituteAdmin.export.json')}</a>
          <a className="ds-btn ds-btn-secondary ds-btn-md" href={exportUrl('csv')} download data-testid="export-csv">{t('instituteAdmin.export.csv')}</a>
        </div>
      </section>
    </Card>
  )
}
