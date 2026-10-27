import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { setClassOptions } from '../adapters/courseAdapter.js'

/** Two switches for one class: show stars / badges / levels, and allow sound effects. Saved at once; nothing is deleted by turning them off. */
export default function ClassOptions({ cls }) {
  const { t } = useTranslation()
  const [values, setValues] = useState({ rewardsEnabled: cls.rewardsEnabled !== false, soundAllowed: cls.soundAllowed !== false })
  const [note, setNote] = useState(null)
  const id = `class-options-${cls.name}`

  async function change(field, checked) {
    const before = values
    setValues({ ...values, [field]: checked })
    setNote(null)
    try {
      const saved = await setClassOptions(cls.name, { [field]: checked })
      setValues({ rewardsEnabled: saved.rewardsEnabled, soundAllowed: saved.soundAllowed })
      setNote({ ok: true, text: t('teacherHome.options.saved') })
    } catch (e) {
      setValues(before)
      setNote({ ok: false, text: t('teacherHome.options.error', { message: e?.message ?? '' }) })
    }
  }

  return (
    <fieldset className="class-options" aria-describedby={`${id}-note`}>
      <legend>{t('teacherHome.options.title')}</legend>
      <label className="class-option">
        <input type="checkbox" checked={values.rewardsEnabled} onChange={(e) => change('rewardsEnabled', e.target.checked)} />
        <span><strong>{t('teacherHome.options.rewards')}</strong><span className="muted">{t('teacherHome.options.rewardsHelp')}</span></span>
      </label>
      <label className="class-option">
        <input type="checkbox" checked={values.soundAllowed} onChange={(e) => change('soundAllowed', e.target.checked)} />
        <span><strong>{t('teacherHome.options.sound')}</strong><span className="muted">{t('teacherHome.options.soundHelp')}</span></span>
      </label>
      <p id={`${id}-note`} role="status" className={note?.ok === false ? 'class-options-error' : 'muted'}>{note?.text ?? ''}</p>
    </fieldset>
  )
}
