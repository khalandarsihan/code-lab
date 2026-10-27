import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

const W = 360
const H = 260
const PAD = { left: 44, right: 14, top: 14, bottom: 40 }
// One symbol per group, so groups differ by shape as well as colour.
const SYMBOLS = ['circle', 'square', 'triangle', 'diamond', 'star', 'hexagon']
const CLASS_COLOURS = ['blue', 'orange', 'green', 'purple', 'pink', 'brown']

/**
 * An SVG scatter plot of items in two numeric features. `points` is [{ id, x, y, group (index), name, state }]; `state` is one of
 * "plain", "taught" (filled), "test" (dashed outline), "near" (the neighbours that decided a prediction: a thick ring) or "wrong" (a cross).
 * The picture is not the only way in: a text description and a list of the same points (each focusable) come with it, and picking a point
 * in the list calls `onSelect`. Groups are told apart by shape AND colour; nothing is colour-only. Numbers stay left to right on an Arabic page.
 */
export default function ScatterPlot({ title, xLabel, yLabel, xRange, yRange, points, groups, selectedId = null, onSelect, describe }) {
  const { t } = useTranslation()
  const id = useId()
  const [listOpen, setListOpen] = useState(false)
  const sx = (v) => PAD.left + ((v - xRange[0]) / (xRange[1] - xRange[0])) * (W - PAD.left - PAD.right)
  const sy = (v) => H - PAD.bottom - ((v - yRange[0]) / (yRange[1] - yRange[0])) * (H - PAD.top - PAD.bottom)
  const ticks = (range) => [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((range[0] + f * (range[1] - range[0])) * 10) / 10)
  const counts = groups.map((g, i) => points.filter((p) => p.group === i).length)
  const summary = describe ?? t('ml.scatter.describe', { count: points.length, x: xLabel, y: yLabel, groups: groups.map((g, i) => `${g}: ${counts[i]}`).join(', ') })
  return (
    <figure className="ml-scatter" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}>
      <figcaption id={`${id}-t`}>{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} className="ml-scatter-svg" direction="ltr">
        <rect x={PAD.left} y={PAD.top} width={W - PAD.left - PAD.right} height={H - PAD.top - PAD.bottom} className="ml-plot-area" />
        {ticks(xRange).map((v) => <g key={`x${v}`}><line x1={sx(v)} x2={sx(v)} y1={PAD.top} y2={H - PAD.bottom} className="ml-grid" /><text x={sx(v)} y={H - PAD.bottom + 14} textAnchor="middle" className="ml-tick">{v}</text></g>)}
        {ticks(yRange).map((v) => <g key={`y${v}`}><line x1={PAD.left} x2={W - PAD.right} y1={sy(v)} y2={sy(v)} className="ml-grid" /><text x={PAD.left - 6} y={sy(v) + 4} textAnchor="end" className="ml-tick">{v}</text></g>)}
        <text x={(PAD.left + W - PAD.right) / 2} y={H - 6} textAnchor="middle" className="ml-axis">{xLabel}</text>
        <text transform={`translate(12 ${(PAD.top + H - PAD.bottom) / 2}) rotate(-90)`} textAnchor="middle" className="ml-axis">{yLabel}</text>
        {points.map((p) => (
          <Mark key={p.id} p={p} cx={sx(p.x)} cy={sy(p.y)} selected={p.id === selectedId} />
        ))}
      </svg>
      <p className="ml-legend" aria-hidden="true">
        {groups.map((g, i) => <span key={g} className="ml-legend-item"><svg viewBox="-8 -8 16 16" width="14" height="14"><Symbol kind={SYMBOLS[i % SYMBOLS.length]} cls={`ml-pt ml-c${i % CLASS_COLOURS.length} is-taught`} /></svg> {g}</span>)}
        <span className="ml-legend-item"><span className="ml-legend-hollow" /> {t('ml.scatter.legendPlain')}</span>
        <span className="ml-legend-item"><span className="ml-legend-dashed" /> {t('ml.scatter.legendTest')}</span>
      </p>
      <p id={`${id}-d`} className="sr-only">{summary}</p>
      <button type="button" className="btn btn-small" aria-expanded={listOpen} aria-controls={`${id}-list`} onClick={() => setListOpen((o) => !o)}>{listOpen ? t('ml.scatter.hideList') : t('ml.scatter.showList')}</button>
      {listOpen && (
        <ul id={`${id}-list`} className="ml-point-list" aria-label={t('ml.scatter.listLabel')}>
          {points.map((p) => (
            <li key={p.id}>
              <button type="button" className={`ml-point-button${p.id === selectedId ? ' is-selected' : ''}`} aria-pressed={p.id === selectedId} onClick={() => onSelect?.(p.id)}>
                <span>{p.name}</span> <span className="ml-point-coords" dir="ltr">({xLabel} {p.x}, {yLabel} {p.y})</span>
                <span className="sr-only"> {t(`ml.scatter.state.${p.state ?? 'plain'}`)}, {groups[p.group] ?? t('ml.scatter.noGroup')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </figure>
  )
}

function Mark({ p, cx, cy, selected }) {
  const state = p.state ?? 'plain'
  const cls = `ml-pt ml-c${(p.group ?? 0) % CLASS_COLOURS.length} is-${state}${selected ? ' is-selected' : ''}${p.group === undefined || p.group === null ? ' is-none' : ''}`
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <title>{p.name}</title>
      <Symbol kind={SYMBOLS[(p.group ?? 0) % SYMBOLS.length]} cls={cls} />
      {state === 'wrong' && <path d="M-5 -5 L5 5 M5 -5 L-5 5" className="ml-cross" />}
    </g>
  )
}

function Symbol({ kind, cls }) {
  switch (kind) {
    case 'square': return <rect x="-5" y="-5" width="10" height="10" className={cls} />
    case 'triangle': return <path d="M0 -6.5 L6 5 H-6 Z" className={cls} />
    case 'diamond': return <path d="M0 -7 L7 0 L0 7 L-7 0 Z" className={cls} />
    case 'star': return <path d="M0 -7 L2 -2 L7 -2 L3 1.5 L4.5 6.5 L0 3.5 L-4.5 6.5 L-3 1.5 L-7 -2 L-2 -2 Z" className={cls} />
    case 'hexagon': return <path d="M0 -6.5 L5.6 -3.2 V3.2 L0 6.5 L-5.6 3.2 V-3.2 Z" className={cls} />
    default: return <circle r="5.5" className={cls} />
  }
}
