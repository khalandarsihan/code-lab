import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { weekdayShort } from '../i18n/format.js'

const W = 320, H = 150, TOP = 12, BOTTOM = 26, LEFT = 4, BAR = 26

/** Attempts per day for the last 7 days: one series, so no legend; the title says what it is. A table version is for screen readers. */
export default function WeeklyChart({ days }) {
  const { t } = useTranslation()
  const [hover, setHover] = useState(null)
  const total = days.reduce((n, d) => n + d.attempts, 0)
  const top = Math.max(4, ...days.map((d) => d.attempts))
  const plotH = H - TOP - BOTTOM
  const step = (W - LEFT) / days.length
  const y = (v) => TOP + plotH - (v / top) * plotH
  const summary = t('home.weeklySummary', { days: days.map((d) => `${weekdayShort(d.date)} ${d.attempts}`).join(', ') })

  return (
    <figure className="weekly">
      <figcaption className="weekly-caption">
        {t('home.checksLast7', { count: total })}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="weekly-svg">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={LEFT} x2={W} y1={y(top * f)} y2={y(top * f)} className="weekly-grid" />
            {f > 0 && <text x={W} y={y(top * f) - 3} textAnchor="end" className="weekly-axis">{Math.round(top * f)}</text>}
          </g>
        ))}
        {days.map((d, i) => {
          const x = LEFT + i * step + (step - BAR) / 2
          const h = Math.max(d.attempts ? 3 : 2, plotH - (y(d.attempts) - TOP))
          const isToday = i === days.length - 1
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={LEFT + i * step} y={TOP} width={step} height={H - TOP - BOTTOM} fill="transparent" />
              <rect
                x={x} y={TOP + plotH - h} width={BAR} height={h} rx={d.attempts ? 4 : 1}
                className={d.attempts ? 'weekly-bar' : 'weekly-bar is-empty'} opacity={hover != null && hover !== i ? 0.55 : 1}
              />
              <text x={x + BAR / 2} y={H - 8} textAnchor="middle" className={isToday ? 'weekly-day is-today' : 'weekly-day'}>{weekdayShort(d.date)}</text>
              {hover === i && (
                <g>
                  <rect x={Math.min(Math.max(x + BAR / 2 - 38, 2), W - 78)} y={Math.max(TOP + plotH - h - 30, 0)} width={76} height={22} rx={6} className="weekly-tip" />
                  <text x={Math.min(Math.max(x + BAR / 2, 40), W - 40)} y={Math.max(TOP + plotH - h - 15, 15)} textAnchor="middle" className="weekly-tip-text">{t('home.check', { count: d.attempts })}</text>
                </g>
              )}
            </g>
          )
        })}
      </svg>
      <table className="ds-sr-only">
        <caption>{t('home.weeklyCaption')}</caption>
        <thead><tr><th scope="col">{t('home.day')}</th><th scope="col">{t('home.checks')}</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.date}><th scope="row">{d.date}</th><td>{d.attempts}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}
