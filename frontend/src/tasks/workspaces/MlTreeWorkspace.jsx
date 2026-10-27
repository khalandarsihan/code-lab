import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { accuracy, measureTree, predictTree, validateTree } from '../checkers/ml/index.js'
import ChallengePanel, { ClassStatPanel } from '../ChallengePanel.jsx'
import { Live, Prompt, useAnnouncer } from '../common.jsx'
import AccuracyMeter from '../ml/AccuracyMeter.jsx'
import BitSays from '../ml/BitSays.jsx'
import ConfusionMatrix from '../ml/ConfusionMatrix.jsx'
import DataTable from '../ml/DataTable.jsx'
import TreeBuilder, { Outline } from '../ml/TreeBuilder.jsx'
import { captionOf, featureName, labelName, outlineLines, pathSentence } from '../ml/describe.js'
import '../ml/ml.css'

const EMPTY = { label: null }

/**
 * ml_tree: build a decision tree by hand. The training rows are scored live; the hidden test rows are scored only when Check is pressed.
 * Rows the tree gets wrong are listed with the way they went down the tree, in plain words.
 */
export default function MlTreeWorkspace({ spec, answer, onChange, feedback, lessonId, taskId, saved }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { message, say } = useAnnouncer()
  const ds = spec.dataset
  const tree = answer?.tree ?? EMPTY
  const train = ds.splits.train.map((id) => ds.rows.find((r) => r.id === id))
  const ids = ds.labels.map((l) => l.id)
  const labelOf = (id) => labelName(ds.labels.find((l) => l.id === id), lang)

  const live = useMemo(() => {
    const problems = validateTree(tree, ds.features, ids)
    const unfinished = problems.filter((p) => p.includes('no label yet')).length
    const broken = problems.filter((p) => !p.includes('no label yet') && !p.includes('questions in a row'))
    let predictions = null
    if (broken.length === 0) {
      try { predictions = train.map((row) => predictTree(tree, row.x)) } catch { predictions = null }
    }
    let size = { depth: 0, nodes: 1 }
    try { size = measureTree(tree) } catch { /* too big: the builder stops it before this */ }
    return { problems, unfinished, predictions, size }
  }, [tree, ds]) // eslint-disable-line react-hooks/exhaustive-deps

  const truth = train.map((r) => r.y)
  const right = live.predictions ? truth.filter((y, i) => live.predictions[i].label === y).length : 0
  const percent = live.predictions ? Math.round(accuracy(truth, live.predictions.map((p) => p.label)) * 1000) / 10 : null
  const wrongRows = live.predictions ? train.map((row, i) => ({ row, p: live.predictions[i] })).filter(({ row, p }) => p.label !== row.y) : []

  const columns = [
    { key: 'row', label: t('mlt.table.row') },
    ...ds.features.map((f) => ({ key: f.name, label: featureName(f, lang), numeric: f.kind === 'numeric' })),
    { key: 'truth', label: t('mlt.table.truth') },
    { key: 'said', label: t('mlt.table.said') },
  ]
  const tableRows = train.map((row, i) => ({
    id: row.id,
    cells: { row: captionOf(row, lang), ...Object.fromEntries(ds.features.map((f) => [f.name, row.x[f.name]])), truth: labelOf(row.y), said: live.predictions?.[i].label ? labelOf(live.predictions[i].label) : '—' },
    mark: live.predictions ? live.predictions[i].label === row.y : undefined,
  }))

  const g = spec.goals ?? {}
  const verdict = (rule) => feedback?.goals?.find((x) => x.rule === rule)
  const goalRows = [
    { rule: 'complete', text: t('mlt.goal.complete') },
    { rule: 'minAccuracy', text: feedback?.reveal ? t('mlt.goal.accuracyShown', { percent: feedback.reveal.minAccuracy, count: spec.hiddenCount }) : t('mlt.goal.accuracy', { count: spec.hiddenCount }) },
    ...(g.maxDepth !== undefined ? [{ rule: 'maxDepth', text: t('mlt.goal.maxDepth', { count: g.maxDepth }) }] : []),
    ...(g.maxNodes !== undefined ? [{ rule: 'maxNodes', text: t('mlt.goal.maxNodes', { count: g.maxNodes }) }] : []),
  ]

  return (
    <div className="task-body ml-ws">
      <Prompt text={spec.prompt} />
      <BitSays mood={percent === 100 ? 'cheer' : wrongRows.length ? 'thinking' : 'happy'}>
        {live.size.nodes === 1 && !tree.label ? t('mlt.bit.start') : percent === null ? t('mlt.bit.fix') : t('mlt.bit.going', { percent })}
      </BitSays>
      <TreeBuilder ds={ds} tree={tree} onChange={(next) => onChange({ tree: next })} maxDepth={g.maxDepth} maxNodes={g.maxNodes} announce={say} />
      <p className="ml-treestats">{t('mlt.stats', { depth: live.size.depth, nodes: live.size.nodes })}{g.maxDepth !== undefined && live.size.depth > g.maxDepth && <strong> {t('mlt.tooDeep', { max: g.maxDepth })}</strong>}</p>
      {live.unfinished > 0 && <p className="task-note">{t('mlt.unfinished', { count: live.unfinished })}</p>}

      <section className="ml-live" aria-label={t('mlt.liveTitle')}>
        <h3>{t('mlt.liveTitle')}</h3>
        <AccuracyMeter label={t('mlt.trainAccuracy')} percent={percent} correct={right} total={train.length} />
        {wrongRows.length > 0 && (
          <div className="ml-wrong">
            <h4>{t('mlt.wrongTitle', { count: wrongRows.length })}</h4>
            <ul>
              {wrongRows.slice(0, 6).map(({ row, p }) => <li key={row.id}><strong>{captionOf(row, lang)}</strong> ({ds.features.map((f) => `${featureName(f, lang)} ${row.x[f.name]}`).join(', ')}): {pathSentence(t, ds, p, row.y, lang)}</li>)}
            </ul>
            {wrongRows.length > 6 && <p className="muted">{t('mlt.wrongMore', { count: wrongRows.length - 6 })}</p>}
          </div>
        )}
        <DataTable caption={t('mlt.table.caption')} columns={columns} rows={tableRows} />
      </section>

      <section className="ml-goals" aria-label={t('mlc.goals')}>
        <h3>{t('mlc.goals')}</h3>
        <ul className="ml-checklist">
          {goalRows.map((r) => {
            const v = verdict(r.rule)
            return (
              <li key={r.rule}>
                <span className="mark" aria-hidden="true">{v === undefined ? '☐' : v.ok ? '✓' : '✗'}</span>
                <span className="sr-only">{v === undefined ? t('robot.goals.todo') : v.ok ? t('tasks.common.correct') : t('tasks.common.notYet')}</span>
                <span>{r.text}</span>
              </li>
            )
          })}
        </ul>
        {!feedback && <p className="robot-hidden-note">{t('mlt.hiddenNote', { count: spec.hiddenCount })}</p>}
      </section>

      {feedback && !feedback.invalid && feedback.hidden && (
        <section className="ml-result" aria-label={t('mlt.resultTitle')}>
          <h3>{t('mlt.resultTitle')}</h3>
          <AccuracyMeter label={t('mlt.hiddenAccuracy')} percent={feedback.hidden.accuracy} correct={feedback.hidden.correct} total={feedback.hidden.total} target={feedback.reveal?.minAccuracy} />
          <ConfusionMatrix labels={ds.labels.map((l) => ({ id: l.id, name: labelName(l, lang) }))} counts={feedback.hidden.confusion.counts} unknown={feedback.hidden.confusion.unknown} title={t('mlt.matrixTitle')} />
          {feedback.hidden.correct < feedback.hidden.total && <p className="task-note">{t('mlt.hiddenWrong', { count: feedback.hidden.total - feedback.hidden.correct })}</p>}
        </section>
      )}
      {feedback?.invalid && <ul className="robot-errors" role="alert">{(feedback.problems ?? []).map((p, i) => <li key={i} lang="en">{p}</li>)}</ul>}
      {feedback?.compare && <Compare ds={ds} compare={feedback.compare} lang={lang} />}
      <ChallengePanel spec={spec} type="ml_tree" feedback={feedback} />
      <ClassStatPanel spec={spec} type="ml_tree" lessonId={lessonId} taskId={taskId} value={feedback?.challenge?.value} passed={Boolean(feedback?.challenge?.stars >= 1 && feedback?.goals?.every((r) => r.ok))} saved={saved} />
      <Live message={message} visible={false} />
    </div>
  )
}

/** After passing: the automatic tree next to the student's own, with the same numbers for both. */
function Compare({ ds, compare, lang }) {
  const { t } = useTranslation()
  const rows = [['yours', compare.yours], ['auto', compare.auto]]
  return (
    <section className="ml-compare" aria-label={t('mlt.compare.title')}>
      <h3>{t('mlt.compare.title')}</h3>
      <BitSays mood="happy">{t('mlt.compare.bit', { depth: compare.maxDepth })}</BitSays>
      <table className="ml-table">
        <caption>{t('mlt.compare.caption')}</caption>
        <thead><tr><th scope="col">{t('mlt.compare.who')}</th><th scope="col">{t('mlt.compare.depth')}</th><th scope="col">{t('mlt.compare.nodes')}</th><th scope="col">{t('mlt.compare.train')}</th><th scope="col">{t('mlt.compare.hidden')}</th></tr></thead>
        <tbody>
          {rows.map(([who, r]) => (
            <tr key={who}><th scope="row">{t(`mlt.compare.${who}`)}</th><td><bdi dir="ltr">{r.depth}</bdi></td><td><bdi dir="ltr">{r.nodes}</bdi></td><td><bdi dir="ltr">{r.train}%</bdi></td><td><bdi dir="ltr">{r.hidden}%</bdi></td></tr>
          ))}
        </tbody>
      </table>
      <h4>{t('mlt.compare.autoTree')}</h4>
      <Outline lines={outlineLines(t, ds, compare.tree, lang)} />
    </section>
  )
}
