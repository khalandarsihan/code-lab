import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { clockText } from '../checkers/auto/env.js'
import { labelOf, num, unitOf, varLabel } from './describe.js'

const W = 640
const PAD = { l: 52, r: 12, t: 8, b: 4 }
const PLOT_H = 84
const RIBBON_H = 14
const MAX_POINTS = 420

/** At most MAX_POINTS points: for each bucket of samples keep the smallest and the largest, so peaks are not lost. */
function reduce(series, count) {
  if (count <= MAX_POINTS) return Array.from({ length: count }, (_, k) => [k, series[k]])
  const size = count / (MAX_POINTS / 2)
  const out = []
  for (let b = 0; b < MAX_POINTS / 2; b++) {
    const from = Math.floor(b * size)
    const to = Math.min(count, Math.floor((b + 1) * size))
    let lo = from
    let hi = from
    for (let k = from; k < to; k++) { if (series[k] < series[lo]) lo = k; if (series[k] > series[hi]) hi = k }
    for (const k of lo < hi ? [lo, hi] : [hi, lo]) out.push([k, series[k]])
  }
  return out
}

/**
 * The time-series graph: one small plot per chosen variable (its safe band shaded, a cursor at the current time) and under them a
 * ribbon for every machine showing when it was on (a ribbon with many short bars is a machine that flickers). Lines differ by dash
 * pattern as well as colour.
 */
export default function AutoGraph({ run, names, cursor, lang }) {
  const { t } = useTranslation()
  const uid = useId().replace(/:/g, '')
  const env = run.env
  const count = run.series.t.length
  const total = Math.max(1, run.series.t[count - 1])
  const x = (secs) => PAD.l + (secs / total) * (W - PAD.l - PAD.r)
  const plots = useMemo(() => names.map((name) => ({ name, points: reduce(run.series.v[env.varIndex[name]], count) })), [names, run, env, count])
  const ribbons = useMemo(
    () =>
      env.actuators.map((a, i) => {
        const bars = []
        let start = -1
        let value = 0
        for (let k = 0; k <= count; k++) {
          const v = k < count ? run.series.a[i][k] : 0
          if (start >= 0 && v !== value) { bars.push({ from: run.series.t[start], to: run.series.t[Math.min(k, count - 1)], value }); start = -1 }
          if (start < 0 && v !== 0 && k < count) { start = k; value = v }
        }
        return { name: a.name, kind: a.kind, bars: bars.length > 120 ? bars.filter((_, j) => j % Math.ceil(bars.length / 120) === 0) : bars, raw: bars.length }
      }),
    [env, run, count],
  )
  const ticks = useMemo(() => {
    const hours = total / 3600
    const step = hours >= 12 ? 4 * 3600 : hours >= 3 ? 3600 : total >= 1800 ? 600 : total >= 300 ? 60 : total >= 60 ? 10 : 2
    const out = []
    for (let secs = 0; secs <= total + 1e-6; secs += step) out.push(secs)
    return out
  }, [total])
  const STYLES = ['var(--scene-s1)', 'var(--scene-s2)', 'var(--scene-s3)', 'var(--scene-s4)']
  const DASH = [undefined, '7 4', '2 4', '9 3 2 3']
  const height = PAD.t + plots.length * (PLOT_H + 22) + ribbons.length * (RIBBON_H + 6) + 26

  return (
    <div className="auto-graph">
      <svg viewBox={`0 0 ${W} ${height}`} className="auto-plot" role="img" aria-labelledby={`${uid}-t ${uid}-d`}>
        <title id={`${uid}-t`}>{t('auto.graph.title')}</title>
        <desc id={`${uid}-d`}>{plots.map((p) => {
          const s = run.series.v[env.varIndex[p.name]]
          let lo = Infinity; let hi = -Infinity
          for (let k = 0; k < count; k++) { lo = Math.min(lo, s[k]); hi = Math.max(hi, s[k]) }
          return t('auto.graph.summary', { thing: varLabel(env, p.name, lang), lo: num(lo), hi: num(hi), unit: unitOf(env, p.name) })
        }).join(' ')}</desc>
        {plots.map((p, i) => {
          const def = env.vars[p.name]
          const top = PAD.t + i * (PLOT_H + 22)
          const lo = def.min
          const hi = def.max
          const y = (v) => top + PLOT_H - ((v - lo) / (hi - lo)) * PLOT_H
          const d = p.points.map(([k, v], j) => `${j ? 'L' : 'M'}${x(run.series.t[k]).toFixed(1)} ${y(v).toFixed(1)}`).join('')
          return (
            <g key={p.name}>
              <rect x={PAD.l} y={top} width={W - PAD.l - PAD.r} height={PLOT_H} className="auto-plot-bg" />
              {def.safe && <rect x={PAD.l} y={y(def.safe[1])} width={W - PAD.l - PAD.r} height={y(def.safe[0]) - y(def.safe[1])} className="auto-plot-safe" />}
              {def.safe && <><line x1={PAD.l} x2={W - PAD.r} y1={y(def.safe[0])} y2={y(def.safe[0])} className="auto-plot-edge" /><line x1={PAD.l} x2={W - PAD.r} y1={y(def.safe[1])} y2={y(def.safe[1])} className="auto-plot-edge" /></>}
              <path d={d} fill="none" stroke={STYLES[i % 4]} strokeDasharray={DASH[i % 4]} strokeWidth="2.4" strokeLinejoin="round" />
              <text x={PAD.l - 6} y={top + 10} textAnchor="end" className="nav-plot-text">{num(hi)}</text>
              <text x={PAD.l - 6} y={top + PLOT_H} textAnchor="end" className="nav-plot-text">{num(lo)}</text>
              <text x={PAD.l} y={top + PLOT_H + 15} className="nav-plot-text nav-plot-unit">{varLabel(env, p.name, lang)} ({unitOf(env, p.name)})</text>
              {cursor !== null && <line x1={x(cursor)} x2={x(cursor)} y1={top} y2={top + PLOT_H} className="auto-plot-cursor" />}
            </g>
          )
        })}
        {ribbons.map((r, i) => {
          const top = PAD.t + plots.length * (PLOT_H + 22) + i * (RIBBON_H + 6)
          return (
            <g key={r.name}>
              <text x={PAD.l - 6} y={top + RIBBON_H - 3} textAnchor="end" className="nav-plot-text">{labelOf(env.actuators[i], lang)}</text>
              <rect x={PAD.l} y={top} width={W - PAD.l - PAD.r} height={RIBBON_H} className="auto-ribbon-bg" />
              {r.bars.map((b, j) => <rect key={j} x={x(b.from)} y={top} width={Math.max(1.5, x(b.to) - x(b.from))} height={RIBBON_H} className="auto-ribbon-on" style={r.kind === 'level' ? { opacity: 0.35 + 0.65 * (b.value / 100) } : undefined} />)}
            </g>
          )
        })}
        {cursor !== null && <line x1={x(cursor)} x2={x(cursor)} y1={PAD.t + plots.length * (PLOT_H + 22)} y2={PAD.t + plots.length * (PLOT_H + 22) + ribbons.length * (RIBBON_H + 6)} className="auto-plot-cursor" />}
        {ticks.map((secs) => <text key={secs} x={x(secs)} y={height - 6} textAnchor="middle" className="nav-plot-text">{clockText(env, secs)}</text>)}
      </svg>
      <p className="nav-graph-note">{t('auto.graph.note')}</p>
    </div>
  )
}
