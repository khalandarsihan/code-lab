import { useId } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * A confusion matrix as an ordinary table: each row is the TRUE label, each column what the model SAID; the diagonal (the right answers)
 * is marked with a tick, the wrong answers with a cross. `unknown[i]` counts items of label i that got no answer.
 * `labels` is [{ id, name }]; `counts[t][p]` is how many of true label t were predicted as p.
 */
export default function ConfusionMatrix({ labels, counts, unknown = [], title }) {
  const { t } = useTranslation()
  const id = useId()
  const hasUnknown = unknown.some((n) => n > 0)
  return (
    <div className="ml-matrix-wrap">
      <table className="ml-matrix" aria-describedby={`${id}-help`}>
        <caption>{title ?? t('ml.matrix.title')}</caption>
        <thead>
          <tr>
            <th scope="col" className="ml-corner"><span className="sr-only">{t('ml.matrix.corner')}</span><span aria-hidden="true">{t('ml.matrix.cornerShort')}</span></th>
            {labels.map((l) => <th scope="col" key={l.id}>{t('ml.matrix.said', { name: l.name })}</th>)}
            {hasUnknown && <th scope="col">{t('ml.matrix.unknown')}</th>}
          </tr>
        </thead>
        <tbody>
          {labels.map((row, r) => (
            <tr key={row.id}>
              <th scope="row">{t('ml.matrix.truly', { name: row.name })}</th>
              {labels.map((col, c) => {
                const n = counts[r]?.[c] ?? 0
                const right = r === c
                return (
                  <td key={col.id} className={`${right ? 'is-right' : 'is-wrong'}${n === 0 ? ' is-zero' : ''}`}>
                    <span className="ml-cell-mark" aria-hidden="true">{n > 0 ? (right ? '✓' : '✗') : ''}</span>
                    <bdi dir="ltr">{n}</bdi>
                    <span className="sr-only"> {right ? t('ml.matrix.srRight', { truth: row.name, count: n }) : t('ml.matrix.srWrong', { truth: row.name, said: col.name, count: n })}</span>
                  </td>
                )
              })}
              {hasUnknown && <td className={`is-wrong${(unknown[r] ?? 0) === 0 ? ' is-zero' : ''}`}><bdi dir="ltr">{unknown[r] ?? 0}</bdi></td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ml-matrix-help" id={`${id}-help`}>{t('ml.matrix.help')}</p>
    </div>
  )
}
