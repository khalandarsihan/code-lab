import { useTranslation } from 'react-i18next'
import { formatNumber } from '../i18n/format.js'

/** Score distribution: how many students are in each 10-point band. The bars carry the numbers, so colour is never the only signal. */
export default function ScoreChart({ distribution, passPercentage }) {
  const { t } = useTranslation()
  const max = Math.max(1, ...distribution)
  const W = 560, H = 190, left = 28, bottom = 28, top = 18
  const bw = (W - left) / distribution.length
  // numbers and an en dash: isolated left-to-right so Arabic does not read "0–9" as "9–0"
  const label = (i) => `\u2066${formatNumber(i * 10)}–${formatNumber(i === 9 ? 100 : i * 10 + 9)}\u2069`
  return (
    <figure className="score-figure">
      <svg className="score-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('teacherTests.results.chartLabel')}>
        <line className="axis" x1={left} y1={H - bottom} x2={W} y2={H - bottom} />
        {distribution.map((n, i) => {
          const h = (n / max) * (H - bottom - top)
          const pass = i * 10 >= passPercentage
          return (
            <g key={i}>
              <rect className={`bar${pass ? ' is-pass' : ''}`} x={left + i * bw + 5} y={H - bottom - h} width={bw - 10} height={h} rx="4" />
              {pass && h > 0 && <text x={left + i * bw + bw / 2} y={H - bottom - h - 14} textAnchor="middle">✓</text>}
              <text x={left + i * bw + bw / 2} y={H - bottom - h - 4} textAnchor="middle" style={{ fontWeight: 700 }}>{n ? formatNumber(n) : ''}</text>
              <text x={left + i * bw + bw / 2} y={H - 10} textAnchor="middle">{label(i)}</text>
            </g>
          )
        })}
      </svg>
      <figcaption className="muted">{t('teacherTests.results.chartCaption', { pass: passPercentage })}</figcaption>
      <table className="ds-sr-only">
        <caption>{t('teacherTests.results.chartLabel')}</caption>
        <tbody>{distribution.map((n, i) => <tr key={i}><th scope="row">{label(i)}</th><td>{n}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}
