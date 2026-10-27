import { Fragment, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { shuffled } from '../checkers/util.js'
import { TOKEN } from '../checkers/fillblanks.js'
import FlowchartView from '../FlowchartView.jsx'
import { Prompt, Verdict, useSeed } from '../common.jsx'
import { renderInline } from '../RichText.jsx'

/** fillblanks: a paragraph (or pseudocode) with dropdown or typed blanks. */
export default function FillBlanksWorkspace({ spec, answer, onChange, feedback, seed: seedProp }) {
  const { t } = useTranslation()
  const seed = useSeed(seedProp)
  const values = answer?.blanks ?? {}
  const marks = Object.fromEntries((feedback?.blanks ?? []).map((b) => [b.id, b.correct]))
  const parts = useMemo(() => {
    const out = []
    let last = 0
    let n = 0
    for (const m of spec.text.matchAll(TOKEN)) {
      out.push({ text: spec.text.slice(last, m.index) })
      out.push({ blank: m[1], number: ++n })
      last = m.index + m[0].length
    }
    out.push({ text: spec.text.slice(last) })
    return out
  }, [spec.text])
  const set = (id, value) => onChange({ blanks: { ...values, [id]: value } })
  const body = parts.map((part, i) => {
    if (part.text !== undefined) return <Fragment key={i}>{spec.code ? part.text : renderInline(part.text, `${i}-`)}</Fragment>
    const def = spec.blanks[part.blank] ?? {}
    const label = t('tasks.blanks.blankN', { number: part.number })
    const options = def.options ? shuffled(def.options, seed + part.number) : null
    return (
      <span key={i} className={`task-blank${marks[part.blank] === true ? ' is-ok' : marks[part.blank] === false ? ' is-bad' : ''}`}>
        {options ? (
          <select aria-label={label} value={values[part.blank] ?? ''} onChange={(e) => set(part.blank, e.target.value)}>
            <option value="">{t('tasks.blanks.choose')}</option>
            {options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        ) : (
          <input
            type="text"
            aria-label={label}
            value={values[part.blank] ?? ''}
            size={Math.max(8, Math.min(24, (values[part.blank] ?? '').length + 3))}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            dir={spec.code ? 'ltr' : undefined}
            onChange={(e) => set(part.blank, e.target.value)}
          />
        )}
        <Verdict ok={marks[part.blank]} />
      </span>
    )
  })
  return (
    <div className="task-body">
      <Prompt text={spec.prompt} />
      {spec.figure && <FlowchartView figure={spec.figure} />}
      {spec.code ? <pre className="task-code" dir="ltr">{body}</pre> : <p className="task-paragraph">{body}</p>}
    </div>
  )
}
