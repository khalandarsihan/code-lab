import { useId } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * An accessible table of rows. `columns` is [{ key, label, numeric? }], `rows` is [{ id, cells: { key: value }, mark?: true|false|null, note? }].
 * A numeric value, and anything marked `code`, is shown left to right even on a right-to-left page. `mark` adds a tick or a cross (and the words
 * for a screen reader). With `onSelect` the first cell of each row is a button, so the whole table can be used with the keyboard.
 */
export default function DataTable({ caption, columns, rows, selectedId = null, onSelect, markLabel, empty }) {
  const { t } = useTranslation()
  const id = useId()
  if (rows.length === 0) return <p className="task-empty">{empty ?? t('ml.table.empty')}</p>
  const showMark = rows.some((r) => r.mark !== undefined)
  return (
    <div className="ml-table-wrap" tabIndex={0} role="region" aria-labelledby={`${id}-cap`}>
      <table className="ml-table">
        <caption id={`${id}-cap`}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => <th scope="col" key={c.key} className={c.numeric ? 'is-numeric' : undefined}>{c.label}</th>)}
            {showMark && <th scope="col">{markLabel ?? t('ml.table.result')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={`${row.id === selectedId ? 'is-selected' : ''}${row.mark === false ? ' is-wrong' : ''}`.trim() || undefined} aria-selected={onSelect ? row.id === selectedId : undefined}>
              {columns.map((c, i) => {
                const value = row.cells[c.key]
                const body = c.numeric ? <bdi dir="ltr">{value}</bdi> : value
                return i === 0 && onSelect ? (
                  <th scope="row" key={c.key}><button type="button" className="ml-row-button" aria-pressed={row.id === selectedId} onClick={() => onSelect(row.id)}>{body}</button></th>
                ) : (
                  <td key={c.key} className={c.numeric ? 'is-numeric' : undefined}>{body}</td>
                )
              })}
              {showMark && (
                <td className="ml-mark-cell">
                  {row.mark === undefined || row.mark === null ? null : (
                    <>
                      <span aria-hidden="true">{row.mark ? '✓' : '✗'}</span>
                      <span className="sr-only">{row.mark ? t('tasks.common.correct') : t('tasks.common.notYet')}</span>
                    </>
                  )}
                  {row.note && <span className="ml-mark-note"> {row.note}</span>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
