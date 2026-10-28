import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from '../hooks/useAsync.js'
import Alert from '../ui/Alert.jsx'
import Button from '../ui/Button.jsx'
import { fileToBase64, imageProblem } from './forms.js'

/**
 * One uploaded image (a logo or a signature) with its preview. It sends the file at once (`onUpload(base64)`), not with the form's Save,
 * and `onRemove()` takes it away. `url` is what the server holds now; `readOnly` shows the preview only.
 */
export default function ImageUpload({ label, hint, url, onUpload, onRemove, onChanged, readOnly = false, testId }) {
  const { t } = useTranslation()
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [shown, setShown] = useState(null)
  const current = shown === null ? url : shown

  async function run(work) {
    setBusy(true)
    setProblem('')
    try {
      const result = await work()
      setShown(result?.url ?? '')
      onChanged?.(result?.url ?? '')
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  async function choose(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    const bad = imageProblem(file)
    if (bad) return setProblem(t(bad))
    await run(async () => onUpload(await fileToBase64(file)))
  }

  return (
    <div className="inst-image" data-testid={testId}>
      <span className="ds-field-label" id={`${id}-label`}>{label}</span>
      <div className="inst-image-box">
        {current ? <img src={current} alt={label} className="inst-image-preview" /> : <span className="muted">{t('institutes.image.none')}</span>}
      </div>
      {hint && <p className="ds-field-hint">{hint}</p>}
      {problem && <Alert tone="error">{problem}</Alert>}
      {!readOnly && (
        <div className="inst-row-actions">
          <input id={id} type="file" accept="image/png" hidden onChange={choose} aria-labelledby={`${id}-label`} data-testid={testId ? `${testId}-input` : undefined} />
          <Button loading={busy} onClick={() => document.getElementById(id).click()}>{t(current ? 'institutes.image.replace' : 'institutes.image.upload')}</Button>
          {current && <Button disabled={busy} onClick={() => run(async () => (await onRemove(), { url: '' }))}>{t('institutes.image.remove')}</Button>}
        </div>
      )}
    </div>
  )
}
