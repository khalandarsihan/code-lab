import { useTranslation } from 'react-i18next'
import Alert from '../ui/Alert.jsx'
import TextField from '../ui/TextField.jsx'
import { removeInstituteImage, uploadInstituteImage } from '../adapters/rosterAdapter.js'
import ImageUpload from './ImageUpload.jsx'

/**
 * The fields of an institute. `platform` shows (and allows) the platform-only ones: name, code, status limits, plan, signatory and ID prefix.
 * An institute admin sees those read only. `errors` is { field: messageKey } from forms.js; `value`/`onChange` hold the form.
 */
export default function InstituteForm({ value, onChange, errors = {}, platform = false, creating = false, institute }) {
  const { t } = useTranslation()
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const err = (key) => (errors[key] ? t(errors[key]) : undefined)
  const readOnly = !platform
  return (
    <div className="inst-form">
      <fieldset>
        <legend>{t('institutes.form.about')}</legend>
        <TextField label={t('institutes.form.name')} value={value.title} onChange={set('title')} error={err('title')} readOnly={readOnly} required={platform} />
        {creating && <TextField label={t('institutes.form.code')} hint={t('institutes.form.codeHint')} value={value.code} onChange={set('code')} error={err('code')} required autoCapitalize="characters" />}
        <TextField label={t('institutes.form.address')} value={value.address} onChange={set('address')} />
        <div className="inst-row">
          <TextField label={t('institutes.form.contactName')} value={value.contactName} onChange={set('contactName')} />
          <TextField label={t('institutes.form.contactEmail')} type="email" value={value.contactEmail} onChange={set('contactEmail')} error={err('contactEmail')} />
          <TextField label={t('institutes.form.contactPhone')} type="tel" value={value.contactPhone} onChange={set('contactPhone')} />
        </div>
      </fieldset>

      <fieldset>
        <legend>{t('institutes.form.look')}</legend>
        <p className="muted">{t('institutes.form.lookHint')}</p>
        {creating ? (
          <p className="muted">{t('institutes.image.saveFirst')}</p>
        ) : (
          <ImageUpload testId="logo-upload" label={t('institutes.image.logo')} hint={t('institutes.image.logoHint')} url={value.logo}
            onUpload={(data) => uploadInstituteImage('logo', data, institute)} onRemove={() => removeInstituteImage('logo', institute)} />
        )}
        <TextField label={t('institutes.form.displayName')} value={value.shortName} onChange={set('shortName')} />
        <div className="inst-row">
          <TextField label={t('institutes.form.taglineOne')} value={value.taglineLine1} onChange={set('taglineLine1')} />
          <TextField label={t('institutes.form.taglineTwo')} value={value.taglineLine2} onChange={set('taglineLine2')} />
        </div>
        <div className="inst-row">
          <TextField label={t('institutes.form.primary')} hint="#7B27C4" value={value.accentPrimary} onChange={set('accentPrimary')} error={err('accentPrimary')} dir="ltr" />
          <TextField label={t('institutes.form.secondary')} hint="#20293A" value={value.accentSecondary} onChange={set('accentSecondary')} error={err('accentSecondary')} dir="ltr" />
          <TextField label={t('institutes.form.footer')} value={value.footerText} onChange={set('footerText')} />
        </div>
      </fieldset>

      <fieldset>
        <legend>{t('institutes.form.signatory')}</legend>
        {!platform && <Alert tone="info">{t('institutes.form.platformOnly')}</Alert>}
        <div className="inst-row">
          <TextField label={t('institutes.form.signatoryName')} value={value.signatoryName} onChange={set('signatoryName')} readOnly={readOnly} />
          <TextField label={t('institutes.form.signatoryTitle')} value={value.signatoryTitle} onChange={set('signatoryTitle')} readOnly={readOnly} />
          <TextField label={t('institutes.form.idPrefix')} hint={t('institutes.form.idPrefixHint')} value={value.idPrefix} onChange={set('idPrefix')} error={err('idPrefix')} readOnly={readOnly} dir="ltr" />
        </div>
        {!creating && (
          <ImageUpload testId="signature-upload" label={t('institutes.image.signature')} hint={t('institutes.image.signatureHint')} url={value.signatureImage} readOnly={readOnly}
            onUpload={(data) => uploadInstituteImage('signature', data, institute)} onRemove={() => removeInstituteImage('signature', institute)} />
        )}
      </fieldset>

      <fieldset>
        <legend>{t('institutes.form.planAndRosters')}</legend>
        <div className="inst-row">
          <TextField label={t('institutes.form.plan')} value={value.plan} onChange={set('plan')} readOnly={readOnly} />
          <TextField label={t('institutes.form.maxStudents')} type="number" min="0" value={value.maxStudents} onChange={set('maxStudents')} error={err('maxStudents')} readOnly={readOnly} />
          <TextField label={t('institutes.form.maxTeachers')} type="number" min="0" value={value.maxTeachers} onChange={set('maxTeachers')} error={err('maxTeachers')} readOnly={readOnly} />
        </div>
        <p className="muted">{t('institutes.form.limitsHint')}</p>
        <label className="inst-check">
          <input type="checkbox" checked={value.teachersMayEditRosters} onChange={set('teachersMayEditRosters')} disabled={readOnly} />
          <span>{t('institutes.form.teachersEdit')}</span>
        </label>
      </fieldset>
    </div>
  )
}
