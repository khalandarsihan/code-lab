import { useTranslation } from 'react-i18next'
import { skeleton } from '../checkers/trace_table.js'
import './auto.css'

/** A read-only table of what the student wrote in each cell (no right/wrong marks: the teacher's result page shows the marking). */
export default function TraceAnswerView({ spec, answer }) {
  const { t } = useTranslation()
  const sk = skeleton(spec)
  if (!sk.ok) return null
  const cells = answer.cells ?? {}
  return (
    <div className="tt-wrap">
      <table className="tt-table" aria-label={t('trace.table')}>
        <thead><tr><th scope="col">{t('trace.step')}</th><th scope="col">{t('trace.line')}</th>{sk.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {sk.lines.map((line, r) => (
            <tr key={r}><th scope="row">{r + 1}</th><td className="tt-given">{line}</td>{sk.columns.map((c) => <td key={c}>{cells[`${r}.${c}`] || ''}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
