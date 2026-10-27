import { useTranslation } from 'react-i18next'
import { clockText, hourOf, isShortRun } from '../checkers/auto/env.js'
import { labelOf, num, varLabel } from './describe.js'

const pct = (v, def) => Math.max(0, Math.min(100, ((v - def.min) / (def.max - def.min)) * 100))

/** One reading as a bar: the safe band is shaded, the marker shows the value; also a role="meter" with the numbers in words. */
function Gauge({ name, env, value, lang }) {
  const { t } = useTranslation()
  const def = env.vars[name]
  const unit = def.unit ?? ''
  const label = varLabel(env, name, lang)
  const out = def.safe ? (value < def.safe[0] ? 'low' : value > def.safe[1] ? 'high' : 'ok') : null
  const text = def.safe ? t(`auto.gauge.${out}`, { value: num(value), unit, lo: def.safe[0], hi: def.safe[1] }) : `${num(value)} ${unit}`
  return (
    <div className={`auto-gauge${out && out !== 'ok' ? ' is-out' : ''}`} role="meter" aria-label={label} aria-valuemin={def.min} aria-valuemax={def.max} aria-valuenow={Math.round(value * 10) / 10} aria-valuetext={text}>
      <div className="auto-gauge-top">
        <span className="auto-gauge-name">{label}</span>
        <span className="auto-gauge-value" dir="ltr">{num(value)} {unit}</span>
      </div>
      <div className="auto-gauge-track" aria-hidden="true">
        {def.safe && <span className="auto-gauge-safe" style={{ insetInlineStart: `${pct(def.safe[0], def)}%`, width: `${pct(def.safe[1], def) - pct(def.safe[0], def)}%` }} />}
        <span className="auto-gauge-mark" style={{ insetInlineStart: `${pct(value, def)}%` }} />
      </div>
      {out && <span className="auto-gauge-note">{out === 'ok' ? '✓ ' : out === 'low' ? '▼ ' : '▲ '}{t(`auto.gauge.state.${out}`)}</span>}
    </div>
  )
}

/** The clock of the run, with day and night: a sun or a moon and the time. */
export function AutoClock({ env, t: seconds }) {
  const { t } = useTranslation()
  const short = isShortRun(env)
  const hour = hourOf(env, seconds)
  const day = hour >= 6 && hour < 18
  return (
    <div className="auto-clock" role="timer" aria-label={t(short ? 'auto.clock.labelShort' : 'auto.clock.label')}>
      <span aria-hidden="true" className="auto-clock-icon">{short ? '⏱' : day ? '☀' : '☾'}</span>
      <span className="auto-clock-time" dir="ltr">{clockText(env, seconds)}</span>
      <span className="auto-clock-word">{short ? t('auto.clock.minutes') : t(day ? 'auto.clock.day' : 'auto.clock.night')}</span>
    </div>
  )
}

/** Gauges for the key variables, then the machines in words (what each one is doing now). */
export default function AutoGauges({ env, state, names, lang }) {
  const { t } = useTranslation()
  return (
    <div className="auto-gauges">
      <div className="auto-gauge-grid">
        {names.map((n) => <Gauge key={n} name={n} env={env} value={state.v[n]} lang={lang} />)}
      </div>
      <ul className="auto-machines" aria-label={t('auto.machines.label')}>
        {env.actuators.map((a) => {
          const s = state.a[a.name]
          const word = a.kind === 'choice' ? s.state : s.on ? (a.kind === 'level' ? t('auto.machines.level', { level: Math.round(s.level * 100) }) : t('auto.machines.on')) : t('auto.machines.off')
          return (
            <li key={a.name} className={s.on ? 'is-on' : ''}>
              <span className="auto-machine-name">{labelOf(a, lang)}</span>
              <span className="auto-machine-state"><span aria-hidden="true">{s.on ? '●' : '○'}</span> {word}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

