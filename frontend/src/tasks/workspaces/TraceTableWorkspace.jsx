import { useId, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Live, Prompt, Verdict, useAnnouncer } from '../common.jsx'
import { formatValue } from '../checkers/auto/trace.js'
import { skeleton } from '../checkers/trace_table.js'
import '../auto/auto.css'

/**
 * trace_table: a short program is shown with its line numbers, and the student fills in what every variable holds after each step.
 * The grid works with the keyboard: Tab moves along a row, Enter / the arrow keys move between cells, and the page announces the line
 * a row belongs to. After Check every cell says only whether it is right. Code and numbers stay left to right, also in Arabic.
 */
export default function TraceTableWorkspace({ spec, answer, onChange, feedback }) {
  const { t } = useTranslation()
  const uid = useId().replace(/:/g, '')
  const announcer = useAnnouncer()
  const sk = useMemo(() => skeleton(spec), [spec])
  const refs = useRef({})
  const cells = answer?.cells ?? {}
  const lines = spec.program.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')
  const given = Object.entries(sk.inputs ?? {})
  if (!sk.ok) return <div className="task-body"><p className="task-error" role="alert">{t('trace.broken')}</p></div>

  const set = (key, value) => onChange({ cells: { ...cells, [key]: value } })
  const move = (r, c, dr, dc) => {
    const next = refs.current[`${r + dr}.${sk.columns[c + dc]}`]
    if (next) { next.focus(); next.select?.() }
  }
  const onKey = (e, r, c) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const step = { ArrowDown: [1, 0], Enter: [1, 0], ArrowUp: [-1, 0] }[e.key]
    if (step) { e.preventDefault(); move(r, c, ...step); return }
    // left / right only leave the box when the cursor is at its edge (so text can still be edited)
    const input = e.currentTarget
    if (e.key === 'ArrowRight' && input.selectionStart === input.value.length && input.selectionEnd === input.value.length) { e.preventDefault(); move(r, c, 0, 1) }
    if (e.key === 'ArrowLeft' && input.selectionStart === 0 && input.selectionEnd === 0) { e.preventDefault(); move(r, c, 0, -1) }
  }
  const verdict = (key) => feedback?.cells?.[key]

  return (
    <div className="task-body">
      <Prompt text={spec.prompt} />
      <p className="task-hint-line">{t('trace.howTo')}</p>
      <pre className="tt-code" aria-label={t('trace.program')} tabIndex={0}>
        {lines.map((line, i) => <span key={i} className="tt-line"><span className="tt-num" aria-hidden="true">{i + 1}</span>{line || ' '}{'\n'}</span>)}
      </pre>
      {given.length > 0 && <p className="task-hint-line">{t('trace.startWith')} {given.map(([k, v]) => <code key={k} dir="ltr">{k} = {formatValue(v)}</code>).reduce((a, b) => [a, ', ', b])}</p>}
      <div className="tt-wrap">
        <table className="tt-table" aria-label={t('trace.table')}>
          <thead>
            <tr>
              <th scope="col">{t('trace.step')}</th>
              <th scope="col">{t('trace.line')}</th>
              {sk.columns.map((c) => <th key={c} scope="col">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {given.length > 0 && (
              <tr>
                <th scope="row">{t('trace.start')}</th>
                <td className="tt-given">–</td>
                {sk.columns.map((c) => <td key={c} className="tt-given">{Object.hasOwn(sk.inputs, c) ? formatValue(sk.inputs[c]) : ''}</td>)}
              </tr>
            )}
            {sk.lines.map((line, r) => (
              <tr key={r}>
                <th scope="row">{r + 1}</th>
                <td className="tt-given" dir="ltr">{line}</td>
                {sk.columns.map((c, ci) => {
                  const key = `${r}.${c}`
                  const v = verdict(key)
                  const filled = String(cells[key] ?? '').trim() !== ''
                  return (
                    <td key={c} className={v === undefined ? '' : v ? (filled ? 'is-ok' : '') : 'is-bad'}>
                      <input
                        ref={(el) => { refs.current[key] = el }}
                        id={`${uid}-${key}`}
                        value={cells[key] ?? ''}
                        onChange={(e) => set(key, e.target.value)}
                        onKeyDown={(e) => onKey(e, r, ci)}
                        onFocus={() => announcer.say(t('trace.focus', { step: r + 1, line, variable: c }))}
                        inputMode="decimal"
                        autoComplete="off"
                        spellCheck={false}
                        aria-label={t('trace.cell', { step: r + 1, line, variable: c })}
                        aria-invalid={v === false ? 'true' : undefined}
                      />
                      {v !== undefined && (v === false || filled) && <Verdict ok={v} />}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="task-hint-line">{t('trace.blankHint')}</p>
      {feedback?.cells && <p role="status" className="task-note">{Object.values(feedback.cells).every(Boolean) ? t('trace.allRight') : t('trace.someWrong', { count: Object.values(feedback.cells).filter((x) => !x).length })}</p>}
      <Live message={announcer.message} visible={false} />
    </div>
  )
}
