import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { fitKnn, predictKnn } from '../checkers/ml/index.js'
import { Outline } from './TreeBuilder.jsx'
import { captionOf, labelName, outlineLines } from './describe.js'

const textOf = (v) => (typeof v === 'string' ? v : '')

/** Read-only pictures of answers to the machine-learning tasks, in words, for teachers and for "Show solution". They need only the PUBLIC spec. */
export function MlClassifyAnswerView({ spec, answer }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const ds = spec.dataset
  const taught = answer.taught ?? {}
  const byId = new Map(ds.rows.map((r) => [r.id, r]))
  const practice = (ds.splits.test ?? []).map((id) => byId.get(id))
  const stats = useMemo(() => {
    const model = fitKnn(ds.features, ds.splits.train.filter((id) => taught[id]).map((id) => ({ id, x: byId.get(id).x, y: taught[id] })), { ...spec.model, labelOrder: spec.classes })
    const right = practice.filter((r) => predictKnn(model, r.x).label === r.y).length
    return { right, total: practice.length }
  }, [spec, answer]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <dl>
        {spec.classes.map((id) => {
          const members = ds.splits.train.filter((r) => taught[r] === id)
          return (
            <div key={id}>
              <dt>{labelName(ds.labels.find((l) => l.id === id), lang)} ({members.length})</dt>
              <dd>{members.map((m) => captionOf(byId.get(m), lang)).join(', ') || t('tasks.view.nothing')}</dd>
            </div>
          )
        })}
      </dl>
      {stats.total > 0 && <p>{t('mlc.view.practice', { right: stats.right, total: stats.total })}</p>}
      {answer.picked && <p>{t('mlc.view.picked', { item: captionOf(byId.get(answer.picked) ?? { id: textOf(answer.picked) }, lang) })}</p>}
    </>
  )
}

export function MlTreeAnswerView({ spec, answer }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  return <Outline lines={outlineLines(t, spec.dataset, answer.tree, lang)} />
}

export function MlIntentAnswerView({ spec, answer }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const name = (id) => labelName({ id, name: spec.intents.find((i) => i.id === id)?.name, ar: spec.intents.find((i) => i.id === id)?.ar }, lang)
  return (
    <>
      {(answer.rules ?? []).length > 0 && (
        <>
          <h4>{t('mli.partA')}</h4>
          <ul>{answer.rules.map((r, i) => <li key={i}><q dir="auto">{textOf(r.keyword)}</q> → {name(r.intent)}</li>)}</ul>
        </>
      )}
      {Object.values(answer.examples ?? {}).some((l) => l.length) && (
        <>
          <h4>{t('mli.partB')}</h4>
          <dl>{spec.intents.filter((i) => (answer.examples?.[i.id] ?? []).length).map((i) => <div key={i.id}><dt>{name(i.id)}</dt><dd>{answer.examples[i.id].map((p) => `“${textOf(p)}”`).join(' ')}</dd></div>)}</dl>
        </>
      )}
    </>
  )
}

export function AiCheckAnswerView({ spec, answer }) {
  const { t } = useTranslation()
  return (
    <>
      <p className="muted">{t('aic.label')}</p>
      <ol>{spec.claims.map((c) => <li key={c.id}>{c.text} — <strong>{answer.verdicts?.[c.id] ? t(`aic.verdict.${answer.verdicts[c.id]}`) : '—'}</strong></li>)}</ol>
      <p><strong>{spec.how.question}</strong></p>
      <ul>{spec.how.options.map((o, i) => <li key={i}>{(answer.how?.selected ?? []).includes(i) ? '☑' : '☐'} {o}</li>)}</ul>
    </>
  )
}
