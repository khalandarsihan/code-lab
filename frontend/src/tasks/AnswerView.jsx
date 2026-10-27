import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { TOKEN } from './checkers/fillblanks.js'
import { measure } from './checkers/typing.js'
import { displayValue, evaluateSheet } from './checkers/formula.js'
import { mergedCells } from './checkers/spreadsheet.js'
import { hasAnswer } from './checkers/index.js'
import AutoAnswerView from './auto/AutoAnswerView.jsx'
import TraceAnswerView from './auto/TraceAnswerView.jsx'
import CircuitAnswerView from './circuit/CircuitAnswerView.jsx'
import NavAnswerView from './nav/NavAnswerView.jsx'
import { AiCheckAnswerView, MlClassifyAnswerView, MlIntentAnswerView, MlTreeAnswerView } from './ml/MlAnswerViews.jsx'
import RobotAnswerView from './robot/RobotAnswerView.jsx'

/**
 * A READ-ONLY, readable picture of an answer (what the student chose), for teachers and for "Show solution".
 * It needs only the public spec: ids and positions in the answer are turned back into the words the student saw.
 */
export default function AnswerView({ type, spec, answer }) {
  const { t } = useTranslation()
  if (!hasAnswer(type, spec, answer)) return <p className="muted">{t('tasks.view.none')}</p>
  const View = VIEWS[type]
  return <div className="task-answer-view">{View ? <View spec={spec} answer={answer} t={t} /> : <pre>{JSON.stringify(answer, null, 1)}</pre>}</div>
}

const fileName = (n) => <bdi dir="ltr">{n}</bdi>

const VIEWS = {
  mcq: ({ spec, answer, t }) => (
    <ul>
      {spec.options.map((option, i) => (
        <li key={i}>{answer.selected.includes(i) ? '☑' : '☐'} {option}{answer.selected.includes(i) && <span className="sr-only"> ({t('tasks.view.chosen')})</span>}</li>
      ))}
    </ul>
  ),
  match: ({ spec, answer }) => (
    <ul>{spec.left.map((left, i) => <li key={i}>{left} → {answer.matches?.[String(i)] ?? '—'}</li>)}</ul>
  ),
  sort: ({ spec, answer, t }) =>
    spec.mode === 'buckets' ? (
      <dl>
        {spec.buckets.map((bucket) => (
          <Fragment key={bucket}>
            <dt>{bucket}</dt>
            <dd>{spec.items.filter((item) => answer.placement?.[item] === bucket).join(', ') || t('tasks.view.nothing')}</dd>
          </Fragment>
        ))}
        {spec.items.some((item) => answer.placement?.[item] === undefined) && (
          <Fragment><dt>{t('tasks.view.unplaced')}</dt><dd>{spec.items.filter((item) => answer.placement?.[item] === undefined).join(', ')}</dd></Fragment>
        )}
      </dl>
    ) : (
      <ol>{(answer.order ?? []).map((item) => <li key={item}>{item}</li>)}</ol>
    ),
  hotspot: ({ spec, answer }) => (
    <ul>{spec.segments.filter((s) => answer.selected.includes(s.id)).map((s) => <li key={s.id}>⚑ <q>{s.text}</q></li>)}</ul>
  ),
  scenario: ({ spec, answer, t }) => {
    const rows = []
    let node = spec.nodes[spec.start]
    for (const index of answer.path ?? []) {
      const choice = node?.choices?.[index]
      if (!choice) break
      rows.push({ text: node.text, label: choice.label })
      node = spec.nodes[choice.next]
    }
    return (
      <ol>
        {rows.map((r, i) => <li key={i}>{r.text} <em>{t('tasks.view.chose')}</em> {r.label}</li>)}
        {node && <li>{node.text}{node.end ? ` (${t('tasks.view.theEnd')})` : ''}</li>}
      </ol>
    )
  },
  typing: ({ spec, answer, t }) => {
    const m = measure(spec, answer)
    return (
      <>
        <blockquote dir={spec.language === 'ar' ? 'rtl' : 'ltr'} lang={spec.language}>{answer.typed}</blockquote>
        <p>{t('tasks.view.typingStats', { accuracy: Math.round(m.accuracy * 10) / 10, wpm: Math.round(m.wpm * 10) / 10, seconds: Math.round((answer.elapsedMs ?? 0) / 1000) })}</p>
      </>
    )
  },
  fileexplorer: ({ answer, t }) => (
    <ol>
      {answer.actions.map((a, i) => (
        <li key={i}>
          {a.op === 'create' && t('tasks.view.created', { name: a.name, folder: a.in || t('tasks.files.root') })}
          {a.op === 'rename' && <>{t('tasks.view.renamedFrom')} {fileName(a.path)} → {fileName(a.name)}</>}
          {a.op === 'move' && <>{t('tasks.view.movedItem')} {fileName(a.path)} → {fileName(a.to || t('tasks.files.root'))}</>}
          {a.op === 'delete' && <>{t('tasks.view.deletedItem')} {fileName(a.path)}</>}
          {a.op === 'restore' && <>{t('tasks.view.restoredItem')} {fileName(a.path)}</>}
        </li>
      ))}
    </ol>
  ),
  spreadsheet: ({ spec, answer, t }) => {
    const cells = mergedCells(spec, answer)
    const sheet = evaluateSheet(cells, spec.rows, spec.cols)
    const entered = Object.entries(answer.cells ?? {}).filter(([ref, raw]) => spec.cells[ref] !== raw)
    return (
      <>
        <ul dir="ltr">
          {entered.map(([ref, raw]) => <li key={ref}><code>{ref}</code> = <code>{raw === '' ? '(empty)' : raw}</code>{raw.startsWith('=') && <> → <code>{displayValue(sheet.valueOf(ref))}</code></>}</li>)}
        </ul>
        {answer.chart?.range && <p>{t('tasks.view.chartOf', { range: answer.chart.range })}</p>}
      </>
    )
  },
  passwordmeter: ({ spec, answer, t }) => (
    <>
      <p>{answer.passed ? t('tasks.view.passwordPassed') : t('tasks.view.passwordNotYet')}</p>
      <ul>{spec.required.map((r) => <li key={r}>{answer.rules?.[r] ? '✓' : '✗'} {t(`tasks.password.rule.${r}`, { count: spec.minLength })}</li>)}</ul>
      <p className="muted">{t('tasks.view.passwordNeverStored')}</p>
    </>
  ),
  robot_grid: ({ spec, answer }) => <RobotAnswerView spec={spec} answer={answer} />,
  robot_nav: ({ spec, answer }) => <NavAnswerView spec={spec} answer={answer} />,
  robot_sumo: ({ spec, answer }) => <NavAnswerView spec={spec} answer={answer} />,
  circuit: ({ spec, answer }) => <CircuitAnswerView spec={spec} answer={answer} />,
  automation: ({ spec, answer }) => <AutoAnswerView spec={spec} answer={answer} />,
  trace_table: ({ spec, answer }) => <TraceAnswerView spec={spec} answer={answer} />,
  ml_classify: ({ spec, answer }) => <MlClassifyAnswerView spec={spec} answer={answer} />,
  ml_tree: ({ spec, answer }) => <MlTreeAnswerView spec={spec} answer={answer} />,
  ml_intent: ({ spec, answer }) => <MlIntentAnswerView spec={spec} answer={answer} />,
  ai_check: ({ spec, answer }) => <AiCheckAnswerView spec={spec} answer={answer} />,
  fillblanks: ({ spec, answer }) => {
    const parts = []
    let last = 0
    for (const m of spec.text.matchAll(TOKEN)) {
      parts.push(spec.text.slice(last, m.index), <strong key={m.index}>[{answer.blanks?.[m[1]] || '…'}]</strong>)
      last = m.index + m[0].length
    }
    parts.push(spec.text.slice(last))
    return spec.code ? <pre dir="ltr">{parts}</pre> : <p>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</p>
  },
}
