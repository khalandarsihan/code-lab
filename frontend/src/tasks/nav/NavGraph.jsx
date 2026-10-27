import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

/** What can be plotted: the unit group it goes in, and how to read it from a frame. */
export const SERIES = {
  distance: { group: 'distance', get: (f) => f.s.distance },
  distance_left: { group: 'distance', get: (f) => f.s.distance_left },
  distance_right: { group: 'distance', get: (f) => f.s.distance_right },
  line_left: { group: 'reading', get: (f) => f.s.line_left },
  line_center: { group: 'reading', get: (f) => f.s.line_center },
  line_right: { group: 'reading', get: (f) => f.s.line_right },
  light: { group: 'reading', get: (f) => f.s.light },
  vl: { group: 'wheel', get: (f) => f.vl },
  vr: { group: 'wheel', get: (f) => f.vr },
  cl: { group: 'wheel', get: (f) => f.cl },
  cr: { group: 'wheel', get: (f) => f.cr },
  heading: { group: 'heading', get: (f) => ((f.h % 360) + 360) % 360 },
}
const GROUPS = { distance: { unit: 'cm' }, reading: { unit: '%', min: 0, max: 100 }, wheel: { unit: '%', min: -100, max: 100 }, heading: { unit: '°', min: 0, max: 360 } }
// Colour AND a dash pattern, so two lines differ without colour.
const STYLES = [
  { color: 'var(--scene-s1)', dash: undefined },
  { color: 'var(--scene-s2)', dash: '7 4' },
  { color: 'var(--scene-s3)', dash: '2 4' },
  { color: 'var(--scene-s4)', dash: '9 3 2 3' },
  { color: 'var(--scene-s5)', dash: '4 2' },
  { color: 'var(--scene-s6)', dash: '1 3' },
]
const W = 640
const H = 190
const PAD = { l: 56, r: 14, t: 12, b: 34 }
const MAX_POINTS = 360

const niceStep = (span) => {
  const raw = span / 5
  const pow = 10 ** Math.floor(Math.log10(raw))
  const f = raw / pow
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * pow
}

function Plot({ group, series, frames, tMax, cursorT, maxRange, ids }) {
  const { t } = useTranslation()
  const def = GROUPS[group]
  const min = def.min ?? 0
  const max = def.max ?? maxRange
  const x = (time) => PAD.l + (time / tMax) * (W - PAD.l - PAD.r)
  const y = (v) => PAD.t + (1 - (Math.min(max, Math.max(min, v)) - min) / (max - min)) * (H - PAD.t - PAD.b)
  const stride = Math.max(1, Math.floor(frames.length / MAX_POINTS))
  const xTicks = []
  const step = niceStep(tMax)
  for (let v = 0; v <= tMax + 1e-9; v += step) xTicks.push(v)
  const yTicks = [min, (min + max) / 2, max]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="nav-plot" role="img" aria-label={t('nav.graph.plotLabel', { names: series.map((s) => t(`nav.sensor.${s.id}`)).join(', '), unit: def.unit })}>
      <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} fill="var(--scene-floor)" stroke="var(--scene-axis)" />
      {yTicks.map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--scene-grid)" />
          <text x={PAD.l - 6} y={y(v) + 6} textAnchor="end" className="nav-plot-text">{Math.round(v)}</text>
        </g>
      ))}
      {xTicks.map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={PAD.t} y2={H - PAD.b} stroke="var(--scene-grid-faint)" />
          <text x={x(v)} y={H - 9} textAnchor="middle" className="nav-plot-text">{Math.round(v * 10) / 10}</text>
        </g>
      ))}
      <text x={W - PAD.r} y={H - 9} textAnchor="end" className="nav-plot-text">{t('nav.graph.seconds')}</text>
      <text x={PAD.l + 6} y={PAD.t + 17} className="nav-plot-text nav-plot-unit">{def.unit}</text>
      {series.map((s) => {
        const pts = []
        for (let i = 0; i < frames.length; i += stride) pts.push(`${x(frames[i].t).toFixed(1)},${y(s.get(frames[i])).toFixed(1)}`)
        return <polyline key={s.id} points={pts.join(' ')} fill="none" stroke={s.style.color} strokeWidth="2.2" strokeDasharray={s.style.dash} strokeLinejoin="round" strokeLinecap="round" />
      })}
      {cursorT !== null && <line x1={x(cursorT)} x2={x(cursorT)} y1={PAD.t} y2={H - PAD.b} stroke="var(--scene-ink)" strokeWidth="1.5" />}
      <title id={ids}>{def.unit}</title>
    </svg>
  )
}

/**
 * The "Graph" tab: pick readings and wheel speeds and see them over time, so a student can see why on/off control wobbles and
 * proportional control is smoother. Each unit gets its own small plot. Drawn here (no chart library); the same data is
 * available as numbers under the graph.
 */
export default function NavGraph({ world, frames, available, selected, onSelect, cursorT = null }) {
  const { t } = useTranslation()
  const uid = useId()
  const tMax = Math.max(1, frames.at(-1)?.t ?? 1)
  const chosen = selected.filter((id) => available.includes(id))
  const withStyle = chosen.map((id, i) => ({ id, ...SERIES[id], style: STYLES[i % STYLES.length] }))
  const groups = [...new Set(withStyle.map((s) => s.group))]
  const stats = useMemo(() => withStyle.map((s) => {
    const values = frames.map((f) => s.get(f)).filter((v) => typeof v === 'number')
    const mean = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)
    // "wobble": how much the reading jumps from one moment to the next (the average change per 0.04 s)
    const wobble = values.length > 1 ? values.slice(1).reduce((a, v, i) => a + Math.abs(v - values[i]), 0) / (values.length - 1) : 0
    return { id: s.id, min: Math.min(...values), max: Math.max(...values), mean, wobble }
  }), [frames, chosen.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id) => onSelect(chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id])

  return (
    <div className="nav-graph">
      <fieldset className="nav-graph-pick">
        <legend>{t('nav.graph.choose')}</legend>
        {available.map((id) => {
          const idx = chosen.indexOf(id)
          const style = idx >= 0 ? STYLES[idx % STYLES.length] : null
          return (
            <label key={id} className={`nav-graph-opt${idx >= 0 ? ' is-on' : ''}`}>
              <input type="checkbox" checked={idx >= 0} onChange={() => toggle(id)} />
              <svg width="30" height="10" aria-hidden="true"><line x1="0" y1="5" x2="30" y2="5" stroke={style?.color ?? 'var(--scene-axis)'} strokeWidth="3" strokeDasharray={style?.dash} /></svg>
              {t(`nav.sensor.${id}`)}
            </label>
          )
        })}
      </fieldset>
      {groups.length === 0 && <p className="muted">{t('nav.graph.none')}</p>}
      {frames.length < 2 && groups.length > 0 && <p className="muted">{t('nav.graph.runFirst')}</p>}
      {frames.length >= 2 && groups.map((g) => (
        <Plot key={g} group={g} series={withStyle.filter((s) => s.group === g)} frames={frames} tMax={tMax} cursorT={cursorT} maxRange={world.robot.maxRange} ids={`${uid}-${g}`} />
      ))}
      {frames.length >= 2 && stats.length > 0 && (
        <details className="nav-graph-table">
          <summary>{t('nav.graph.asNumbers')}</summary>
          <table>
            <caption className="sr-only">{t('nav.graph.tableCaption')}</caption>
            <thead><tr><th scope="col">{t('nav.graph.series')}</th><th scope="col">{t('nav.graph.min')}</th><th scope="col">{t('nav.graph.mean')}</th><th scope="col">{t('nav.graph.max')}</th><th scope="col">{t('nav.graph.wobble')}</th></tr></thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.id}><th scope="row">{t(`nav.sensor.${s.id}`)}</th><td>{s.min.toFixed(1)}</td><td>{s.mean.toFixed(1)}</td><td>{s.max.toFixed(1)}</td><td>{s.wobble.toFixed(2)}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="nav-graph-note">{t('nav.graph.wobbleNote')}</p>
        </details>
      )}
    </div>
  )
}
