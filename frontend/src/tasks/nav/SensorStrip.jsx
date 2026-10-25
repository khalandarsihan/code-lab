import { useTranslation } from 'react-i18next'
import { distanceMounts, lineMounts } from '../checkers/nav/layout.js'

/** One horizontal bar with a number: `min`..`max`, filled from `from` (0, or the middle for wheel speeds). */
function Bar({ id, label, value, min, max, unit, fromMiddle = false, tone }) {
  const span = max - min
  const pos = (v) => ((Math.min(max, Math.max(min, v)) - min) / span) * 100
  const start = fromMiddle ? Math.min(pos(0), pos(value)) : 0
  const end = fromMiddle ? Math.max(pos(0), pos(value)) : pos(value)
  const shown = Math.round(value * 10) / 10
  return (
    <div className={`nav-bar${tone ? ` is-${tone}` : ''}`} role="meter" aria-valuemin={min} aria-valuemax={max} aria-valuenow={shown} aria-valuetext={`${shown} ${unit}`} aria-labelledby={id}>
      <span className="nav-bar-label" id={id}>{label}</span>
      <span className="nav-bar-track" aria-hidden="true">
        <span className="nav-bar-fill" style={{ insetInlineStart: `${start}%`, width: `${Math.max(0.8, end - start)}%` }} />
        {fromMiddle && <span className="nav-bar-mid" />}
      </span>
      <span className="nav-bar-value" aria-hidden="true">{shown}{unit === '%' ? '' : ` ${unit}`}</span>
    </div>
  )
}

/** The live "sensor dashboard": bars for distance and line readings, wheel speeds, light, bumper, and the timer. */
export default function SensorStrip({ world, frame, uid }) {
  const { t } = useTranslation()
  const R = world.robot
  const distances = Object.keys(distanceMounts(R)).filter((n) => frame.s[n] !== undefined)
  const lines = Object.keys(lineMounts(R)).filter((n) => frame.s[n] !== undefined)
  return (
    <div className="nav-strip" role="group" aria-label={t('nav.strip.label')}>
      <div className="nav-strip-time" aria-label={t('nav.strip.time', { time: frame.t.toFixed(1) })}>
        <span className="nav-time-num">{frame.t.toFixed(1)}</span> <span>{t('nav.strip.seconds')}</span>
      </div>
      <div className="nav-strip-group">
        {distances.map((n) => <Bar key={n} id={`${uid}-${n}`} label={t(`nav.sensor.${n}`)} value={frame.s[n]} min={0} max={R.maxRange} unit="cm" tone={frame.s[n] < R.maxRange - 0.01 ? 'hit' : undefined} />)}
        {lines.map((n) => <Bar key={n} id={`${uid}-${n}`} label={t(`nav.sensor.${n}`)} value={frame.s[n]} min={0} max={100} unit="%" />)}
        {frame.s.light !== undefined && <Bar id={`${uid}-light`} label={t('nav.sensor.light')} value={frame.s.light} min={0} max={100} unit="%" />}
        {frame.s.bumper !== undefined && (
          <div className={`nav-chip${frame.s.bumper ? ' is-on' : ''}`} role="status" aria-label={t('nav.sensor.bumper')}>
            <span aria-hidden="true">{frame.s.bumper ? '●' : '○'}</span> {t('nav.sensor.bumper')}: {frame.s.bumper ? t('nav.strip.pressed') : t('nav.strip.free')}
          </div>
        )}
      </div>
      <div className="nav-strip-group">
        <Bar id={`${uid}-vl`} label={t('nav.sensor.vl')} value={frame.vl} min={-100} max={100} unit="%" fromMiddle />
        <Bar id={`${uid}-vr`} label={t('nav.sensor.vr')} value={frame.vr} min={-100} max={100} unit="%" fromMiddle />
        {frame.lamp > 0 && <Bar id={`${uid}-lamp`} label={t('nav.sensor.lamp')} value={frame.lamp} min={0} max={100} unit="%" />}
      </div>
    </div>
  )
}
