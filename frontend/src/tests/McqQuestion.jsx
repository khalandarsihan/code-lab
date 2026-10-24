import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { formatNumber } from '../i18n/format.js'
import Markup from '../components/Markup.jsx'

export default function McqQuestion({ item, value, onChange }) {
  const { t } = useTranslation()
  const name = useId()
  const labelId = `${name}-q`
  return (
    <div className="mcq">
      <div id={labelId} className="mcq-question">
        <span className="mcq-number">{t('tests.session.question', { number: formatNumber(item.sequence) })}</span>
        <Markup text={item.question} />
      </div>
      <div className="mcq-options" role="radiogroup" aria-labelledby={labelId}>
        {item.options.map((option, i) => (
          <label key={i} className={`mcq-option${value === String(i) ? ' is-chosen' : ''}`}>
            <input type="radio" name={name} value={i} checked={value === String(i)} onChange={() => onChange(String(i))} />
            <span>{option}</span>
          </label>
        ))}
      </div>
      {value !== '' && (
        <button type="button" className="ds-btn ds-btn-ghost ds-btn-sm mcq-clear" onClick={() => onChange('')}>
          {t('tests.session.clearAnswer')}
        </button>
      )}
    </div>
  )
}
