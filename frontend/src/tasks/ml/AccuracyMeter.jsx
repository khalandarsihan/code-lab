import { useTranslation } from 'react-i18next'

/**
 * A bar for an accuracy (0 to 100), with the number written beside it: how many were right out of how many when those are known.
 * `target` (a percent) draws a tick where the goal is; the lessons pass it only once the goal is allowed to be shown.
 * Nothing depends on colour: the figure, the words and the tick's label carry the meaning.
 */
export default function AccuracyMeter({ label, percent, correct, total, target, tone }) {
  const { t } = useTranslation()
  if (percent === null || percent === undefined) {
    return (
      <div className="ml-meter is-empty">
        <span className="ml-meter-label">{label}</span>
        <span className="ml-meter-note">{t('ml.meter.none')}</span>
      </div>
    )
  }
  const value = Math.max(0, Math.min(100, percent))
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1)
  const counts = total ? t('ml.meter.counts', { correct, total }) : ''
  const reached = target !== undefined && value >= target
  return (
    <div className={`ml-meter${tone ? ` is-${tone}` : ''}`}>
      <span className="ml-meter-label" id={`ml-meter-${label}`}>{label}</span>
      <div className="ml-meter-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-valuetext={`${t('ml.meter.valueText', { percent: text })}${counts ? `, ${counts}` : ''}`} aria-label={label}>
        <div className="ml-meter-fill" style={{ inlineSize: `${value}%` }} />
        {target !== undefined && <div className="ml-meter-target" style={{ insetInlineStart: `${Math.max(0, Math.min(100, target))}%` }} title={t('ml.meter.target', { percent: target })} />}
      </div>
      <span className="ml-meter-value" dir="ltr"><strong>{text}%</strong>{counts && <span className="ml-meter-counts"> ({counts})</span>}</span>
      {target !== undefined && <span className="ml-meter-note">{reached ? t('ml.meter.reached', { percent: target }) : t('ml.meter.goal', { percent: target })}</span>}
    </div>
  )
}
