import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { describeFlowchart, layoutFlowchart } from './checkers/flowchart.js'

const SHAPES = {
  start: ({ n }) => <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={n.h / 2} className="fc-shape fc-start" />,
  end: ({ n }) => <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={n.h / 2} className="fc-shape fc-end" />,
  process: ({ n }) => <rect x={n.x} y={n.y} width={n.w} height={n.h} rx="4" className="fc-shape fc-process" />,
  input: ({ n }) => <polygon points={`${n.x + 14},${n.y} ${n.x + n.w},${n.y} ${n.x + n.w - 14},${n.y + n.h} ${n.x},${n.y + n.h}`} className="fc-shape fc-input" />,
  decision: ({ n }) => <polygon points={`${n.cx},${n.y} ${n.x + n.w},${n.cy} ${n.cx},${n.y + n.h} ${n.x},${n.cy}`} className="fc-shape fc-decision" />,
}

/**
 * A READ-ONLY flowchart drawn from a small spec (see checkers/flowchart.js), with a text alternative: the same chart as a numbered
 * list in reading order. A box with `missing` is drawn dashed with "?" and its tag; the task asks for what goes in it.
 * Shapes differ (rounded, box, slanted, diamond), so the kind of box never depends on colour.
 */
export default function FlowchartView({ figure }) {
  const { t } = useTranslation()
  const uid = useId().replace(/:/g, '')
  const layout = useMemo(() => layoutFlowchart(figure), [figure])
  const steps = useMemo(() => describeFlowchart(figure), [figure])
  const title = figure.title || t('flowchart.title')
  return (
    <figure className="fc">
      <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="fc-svg" role="img" aria-labelledby={`${uid}-t`} aria-describedby={`${uid}-alt`}>
        <title id={`${uid}-t`}>{title}</title>
        <defs>
          <marker id={`${uid}-arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" className="fc-arrow-head" /></marker>
        </defs>
        {layout.edges.map((e, i) => (
          <g key={i}>
            <polyline points={e.path.map((p) => p.join(',')).join(' ')} fill="none" className={e.back ? 'fc-edge fc-back' : 'fc-edge'} markerEnd={`url(#${uid}-arrow)`} />
            {e.label && <text x={e.path[0][0] + (e.path[1][0] > e.path[0][0] ? 10 : 8)} y={e.path[0][1] + (e.path[1][1] > e.path[0][1] ? 16 : -6)} className="fc-label">{e.label}</text>}
          </g>
        ))}
        {layout.nodes.map((n) => {
          const Shape = SHAPES[n.type]
          return (
            <g key={n.id} className={n.tag !== undefined ? 'fc-node is-missing' : 'fc-node'}>
              <Shape n={n} />
              {n.lines.map((line, i) => <text key={i} x={n.cx} y={n.cy + (i - (n.lines.length - 1) / 2) * 15 + 5} textAnchor="middle" className="fc-text">{line}</text>)}
              {n.tag !== undefined && <text x={n.x + 8} y={n.y + 14} className="fc-tag">{n.tag}</text>}
            </g>
          )
        })}
      </svg>
      <figcaption>
        <details className="fc-alt" id={`${uid}-alt`}>
          <summary>{t('flowchart.textAlt')}</summary>
          <ol>
            {steps.map((s) => (
              <li key={s.step} value={s.step}>
                <strong>{t(`flowchart.type.${s.type}`)}</strong>
                {s.missing !== undefined ? <> {t('flowchart.missingBox', { tag: s.missing })}</> : <> <span>{s.text}</span></>}
                {s.goes.length > 0 && <> — {s.goes.map((g, i) => <span key={i}>{i > 0 ? '; ' : ''}{g.label ? t('flowchart.goesLabel', { label: g.label, step: g.step }) : t('flowchart.goes', { step: g.step })}</span>)}</>}
              </li>
            ))}
          </ol>
        </details>
      </figcaption>
    </figure>
  )
}
