import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { colName, displayValue, evaluateSheet, expandRange, normalizeRange, parseCell, parseRef, refOf } from '../checkers/formula.js'
import { mergedCells } from '../checkers/spreadsheet.js'
import { Live, Prompt, Verdict, useAnnouncer } from '../common.jsx'

/**
 * spreadsheet: a small grid (up to 10 x 10) with formulas (SUM, AVERAGE, MIN, MAX, COUNT, + - * /, cell references)
 * and a bar chart of a chosen range. Keyboard: arrows move, typing or F2/Enter edits, Enter commits, Esc cancels,
 * Delete clears, Shift+arrows select a range for the chart. Formulas are worked out by the safe parser in checkers/formula.js.
 */
export default function SpreadsheetWorkspace({ spec, answer, onChange, feedback }) {
  const { t } = useTranslation()
  const { message, say } = useAnnouncer()
  const [cursor, setCursor] = useState({ row: 0, col: 0 })
  const [anchor, setAnchor] = useState(null) // the other corner of a selected range
  const [edit, setEdit] = useState(null) // text being typed, or null
  const [rangeText, setRangeText] = useState(answer?.chart?.range ?? '')
  const [rangeError, setRangeError] = useState('')
  const barRef = useRef(null)
  const gridRef = useRef(null)

  const locked = useMemo(() => new Set(spec.locked.map((r) => r.toUpperCase())), [spec.locked])
  const cells = useMemo(() => mergedCells(spec, answer), [spec, answer])
  const sheet = useMemo(() => evaluateSheet(cells, spec.rows, spec.cols), [cells, spec.rows, spec.cols])
  const ref = refOf(cursor.row, cursor.col)
  const selectedRange = anchor ? `${refOf(Math.min(anchor.row, cursor.row), Math.min(anchor.col, cursor.col))}:${refOf(Math.max(anchor.row, cursor.row), Math.max(anchor.col, cursor.col))}` : ref
  const inSelection = (r, c) =>
    anchor
      ? r >= Math.min(anchor.row, cursor.row) && r <= Math.max(anchor.row, cursor.row) && c >= Math.min(anchor.col, cursor.col) && c <= Math.max(anchor.col, cursor.col)
      : false

  const raw = cells[ref] ?? ''
  const describe = (r, c) => {
    const key = refOf(r, c)
    const value = sheet.valueOf(key)
    const text = displayValue(value)
    const isFormula = parseCell(cells[key]).kind === 'formula'
    return { key, text, isFormula, error: value !== null && typeof value === 'object' }
  }

  const move = (dRow, dCol, extend = false) => {
    const next = { row: Math.max(0, Math.min(spec.rows - 1, cursor.row + dRow)), col: Math.max(0, Math.min(spec.cols - 1, cursor.col + dCol)) }
    if (extend) setAnchor((a) => a ?? cursor)
    else setAnchor(null)
    setCursor(next)
    const d = describe(next.row, next.col)
    say(`${d.key}: ${d.text || t('tasks.sheet.empty')}${locked.has(d.key) ? `, ${t('tasks.sheet.locked')}` : ''}`)
    requestAnimationFrame(() => gridRef.current?.querySelector(`[data-cell="${refOf(next.row, next.col)}"]`)?.focus())
  }

  const commit = (text, then) => {
    if (locked.has(ref)) {
      say(t('tasks.sheet.lockedCell', { cell: ref }))
      setEdit(null)
      return
    }
    const next = { ...(answer?.cells ?? {}) }
    if (text === '' && cells[ref] === undefined) delete next[ref]
    else next[ref] = text
    onChange({ ...answer, cells: next })
    setEdit(null)
    const result = evaluateSheet(mergedCells(spec, { cells: next }), spec.rows, spec.cols).valueOf(ref)
    say(t('tasks.sheet.entered', { cell: ref, value: displayValue(result) || t('tasks.sheet.empty') }))
    then?.()
  }

  const beginEdit = (initial) => {
    if (locked.has(ref)) return say(t('tasks.sheet.lockedCell', { cell: ref }))
    setEdit(initial ?? raw)
    barRef.current?.focus() // at once, so the next key the student presses goes into the formula bar
  }

  const onGridKey = (e) => {
    const extend = e.shiftKey
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1, 0, extend) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1, 0, extend) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); move(0, document.documentElement.dir === 'rtl' ? 0 : 1, extend) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); move(0, -1, extend) }
    else if (e.key === 'Tab' && !e.shiftKey && cursor.col < spec.cols - 1) { e.preventDefault(); move(0, 1) }
    else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); beginEdit() }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (!locked.has(ref)) commit('') }
    else if (e.key === 'Escape') setAnchor(null)
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); beginEdit(e.key) }
  }
  const onBarKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commit(edit, () => { move(1, 0) }) }
    else if (e.key === 'Tab' && edit !== null) { e.preventDefault(); commit(edit, () => { move(0, 1) }) }
    else if (e.key === 'Escape') { setEdit(null); requestAnimationFrame(() => gridRef.current?.querySelector(`[data-cell="${ref}"]`)?.focus()) }
  }

  // ---- chart ---------------------------------------------------------------------------------------
  const chartRange = normalizeRange(answer?.chart?.range)
  const chart = useMemo(() => {
    if (!chartRange) return null
    const [a, b] = chartRange.split(':')
    const members = expandRange(a, b ?? a)
    const A = parseRef(a)
    const B = parseRef(b ?? a)
    const oneColumn = A.col === B.col
    const oneRow = A.row === B.row
    return members
      .map((key) => {
        const value = sheet.valueOf(key)
        const p = parseRef(key)
        const labelKey = oneColumn && p.col > 0 ? refOf(p.row, p.col - 1) : oneRow && p.row > 0 ? refOf(p.row - 1, p.col) : null
        const labelValue = labelKey ? cells[labelKey] : null
        const label = labelValue && parseCell(labelValue).kind === 'text' ? labelValue : key
        return { key, label, value: typeof value === 'number' ? value : null }
      })
      .filter((m) => m.value !== null)
  }, [chartRange, sheet, cells])

  const showChart = () => {
    const range = normalizeRange(rangeText)
    const inside = range && range.split(':').every((r) => {
      const p = parseRef(r)
      return p.row < spec.rows && p.col < spec.cols
    })
    if (!inside) {
      setRangeError(t('tasks.sheet.badRange', { rows: spec.rows, cols: colName(spec.cols - 1) }))
      return
    }
    setRangeError('')
    onChange({ ...answer, chart: { range } })
    say(t('tasks.sheet.chartShown', { range }))
  }

  const goals = feedback?.goals
  return (
    <div className="task-body task-sheet">
      <Prompt text={spec.prompt} />
      <div className="task-formula-bar" dir="ltr">
        <label htmlFor="task-sheet-bar" className="task-cellname">{ref}</label>
        <input
          id="task-sheet-bar"
          ref={barRef}
          type="text"
          value={edit ?? raw}
          readOnly={locked.has(ref)}
          autoComplete="off"
          spellCheck={false}
          aria-label={t('tasks.sheet.formulaBar', { cell: ref })}
          onChange={(e) => setEdit(e.target.value)}
          onKeyDown={onBarKey}
          onBlur={() => (edit !== null && edit !== raw ? commit(edit) : setEdit(null))}
        />
      </div>
      <p className="task-hint-line">{t('tasks.sheet.keys')}</p>
      <div className="task-grid-wrap" dir="ltr">
        <table className="task-grid" role="grid" aria-label={t('tasks.sheet.title')} aria-rowcount={spec.rows} aria-colcount={spec.cols} ref={gridRef} onKeyDown={onGridKey}>
          <thead>
            <tr>
              <th scope="col" aria-hidden="true" />
              {Array.from({ length: spec.cols }, (_, c) => <th key={c} scope="col">{colName(c)}</th>)}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: spec.rows }, (_, r) => (
              <tr key={r}>
                <th scope="row">{r + 1}</th>
                {Array.from({ length: spec.cols }, (_, c) => {
                  const d = describe(r, c)
                  const isCursor = cursor.row === r && cursor.col === c
                  return (
                    <td
                      key={c}
                      role="gridcell"
                      data-cell={d.key}
                      tabIndex={isCursor ? 0 : -1}
                      aria-selected={isCursor || inSelection(r, c)}
                      aria-readonly={locked.has(d.key) || undefined}
                      aria-label={`${d.key}: ${d.text || t('tasks.sheet.empty')}${d.isFormula ? `, ${t('tasks.sheet.formula')} ${cells[d.key]}` : ''}${locked.has(d.key) ? `, ${t('tasks.sheet.locked')}` : ''}`}
                      className={`${isCursor ? 'is-cursor' : ''}${inSelection(r, c) ? ' in-range' : ''}${locked.has(d.key) ? ' is-locked' : ''}${d.error ? ' is-error' : ''}${typeof sheet.valueOf(d.key) === 'number' ? ' is-number' : ''}`}
                      onClick={(e) => {
                        if (e.shiftKey) setAnchor((a) => a ?? cursor)
                        else setAnchor(null)
                        setCursor({ row: r, col: c })
                      }}
                      onDoubleClick={() => beginEdit()}
                    >
                      {d.text}
                      {locked.has(d.key) && <span className="task-lock" aria-hidden="true"> 🔒</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {spec.chart && (
        <section className="task-chart-box" aria-label={t('tasks.sheet.chartTitle')}>
          <h3>{t('tasks.sheet.chartTitle')}</h3>
          <div className="task-chart-controls">
            <label htmlFor="task-sheet-range">{t('tasks.sheet.chartRange')}</label>
            <input id="task-sheet-range" type="text" dir="ltr" value={rangeText} placeholder="B2:B5" onChange={(e) => setRangeText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && showChart()} />
            <button type="button" className="task-tool" onClick={() => setRangeText(selectedRange)}>{t('tasks.sheet.useSelection', { range: selectedRange })}</button>
            <button type="button" className="task-tool is-primary" onClick={showChart}>{t('tasks.sheet.showChart')}</button>
          </div>
          {rangeError && <p className="task-error" role="alert">{rangeError}</p>}
          {chart && <BarChart title={t('tasks.sheet.chartOf', { range: chartRange })} bars={chart} empty={t('tasks.sheet.noNumbers')} />}
        </section>
      )}
      {goals && (
        <ul className="task-goals" aria-label={t('tasks.sheet.goals')}>
          {goals.map((g, i) => <li key={i}><Verdict ok={g.passed} /> {g.label}</li>)}
        </ul>
      )}
      <Live message={message} />
    </div>
  )
}

/** A simple bar chart in SVG. Every bar has its value printed on it, and there is a text table for screen readers. */
function BarChart({ title, bars, empty }) {
  if (bars.length === 0) return <p className="task-empty">{empty}</p>
  const W = 340
  const H = 170
  const pad = { l: 8, r: 8, t: 22, b: 36 }
  const max = Math.max(...bars.map((b) => b.value), 0)
  const min = Math.min(...bars.map((b) => b.value), 0)
  const span = max - min || 1
  const slot = (W - pad.l - pad.r) / bars.length
  const y = (v) => pad.t + ((max - v) / span) * (H - pad.t - pad.b)
  return (
    <figure className="task-chart" dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${bars.map((b) => `${b.label} ${displayValue(b.value)}`).join(', ')}`}>
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} className="task-chart-axis" />
        {bars.map((b, i) => {
          const x = pad.l + i * slot + slot * 0.15
          const w = slot * 0.7
          const top = Math.min(y(b.value), y(0))
          return (
            <g key={b.key}>
              <rect x={x} y={top} width={w} height={Math.max(1, Math.abs(y(b.value) - y(0)))} className="task-chart-bar" />
              <text x={x + w / 2} y={top - 4} textAnchor="middle" className="task-chart-value">{displayValue(b.value)}</text>
              <text x={x + w / 2} y={H - 18} textAnchor="middle" className="task-chart-label">{b.label.length > 9 ? `${b.label.slice(0, 8)}…` : b.label}</text>
            </g>
          )
        })}
      </svg>
      <figcaption>{title}</figcaption>
      <table className="sr-only">
        <tbody>{bars.map((b) => <tr key={b.key}><th>{b.label}</th><td>{displayValue(b.value)}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}
