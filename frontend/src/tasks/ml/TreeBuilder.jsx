import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LIMITS } from '../checkers/ml/limits.js'
import { featureName, labelName, outlineLines } from './describe.js'

const isQuestion = (n) => n && n.feature !== undefined

/** A new question for a leaf: the first feature, a sensible cut, and the old leaf's label on the "yes" side. */
export function questionFor(ds, feature, keep = null) {
  const f = ds.features.find((x) => x.name === feature) ?? ds.features[0]
  const rows = ds.rows
  if (f.kind === 'numeric') {
    const values = rows.map((r) => r.x[f.name]).sort((a, b) => a - b)
    const middle = values.length ? values[Math.floor(values.length / 2)] : ((f.min ?? 0) + (f.max ?? 10)) / 2
    return { feature: f.name, op: '<=', threshold: middle, yes: { label: keep }, no: { label: null } }
  }
  return { feature: f.name, category: f.values[0], yes: { label: keep }, no: { label: null } }
}

/** The same node with one change, found by a path of "yes"/"no". */
export function updateAt(tree, path, change) {
  if (path.length === 0) return change(tree)
  const [head, ...rest] = path
  return { ...tree, [head]: updateAt(tree[head], rest, change) }
}

/** A number box that lets a person type freely ("", "-", "1.") and only passes on a finished number. */
function NumberField({ value, onValue, label }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText((old) => (Number(old) === value ? old : String(value))), [value])
  return (
    <input
      type="text"
      inputMode="decimal"
      dir="ltr"
      className="ml-number"
      aria-label={label}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const v = Number(e.target.value.trim())
        if (e.target.value.trim() !== '' && Number.isFinite(v)) onValue(v)
      }}
    />
  )
}

/**
 * The decision-tree builder: every node is either a leaf (it says a label) or a question about one feature with a "yes" and a "no" branch.
 * Everything is an ordinary form control, so it works with the keyboard; the text outline below says the same tree in words.
 * `maxDepth` limits the questions in a row; `maxNodes` the size.
 */
export default function TreeBuilder({ ds, tree, onChange, maxDepth, maxNodes, announce }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const uid = useId()
  const depthLimit = Math.min(maxDepth ?? LIMITS.depth, LIMITS.depth)
  const nodeLimit = Math.min(maxNodes ?? LIMITS.nodes, LIMITS.nodes)
  const count = (n) => (isQuestion(n) ? 1 + count(n.yes) + count(n.no) : 1)
  const total = count(tree)

  const where = (path) => (path.length === 0 ? t('mlt.where.root') : path.map((p) => t(p === 'yes' ? 'ml.q.yes' : 'ml.q.no')).join(' → '))
  const set = (path, change, said) => {
    onChange(updateAt(tree, path, change))
    if (said) announce?.(said)
  }
  const ask = (path) => set(path, (leaf) => questionFor(ds, ds.features[0].name, leaf.label ?? null), t('mlt.say.asked', { where: where(path) }))
  const remove = (path) => set(path, (q) => ({ label: q.yes?.feature === undefined ? q.yes?.label ?? null : null }), t('mlt.say.removed', { where: where(path) }))

  function renderNode(node, path) {
    const depth = path.length
    const here = where(path)
    if (!isQuestion(node)) {
      const canAsk = depth < depthLimit && total + 2 <= nodeLimit
      return (
        <div className="ml-node is-leaf">
          <label className="ml-field">
            <span>{t('mlt.leaf')}</span>
            <select value={node.label ?? ''} aria-label={t('mlt.leafAria', { where: here })} onChange={(e) => set(path, () => ({ label: e.target.value || null }), e.target.value ? t('mlt.say.leaf', { where: here, label: labelName(ds.labels.find((l) => l.id === e.target.value), lang) }) : null)}>
              <option value="">{t('mlt.chooseLabel')}</option>
              {ds.labels.map((l) => <option key={l.id} value={l.id}>{labelName(l, lang)}</option>)}
            </select>
          </label>
          <button type="button" className="task-mini" disabled={!canAsk} onClick={() => ask(path)} aria-label={t('mlt.askAria', { where: here })}>
            {t('mlt.ask')}
          </button>
          {!canAsk && <span className="ml-limit-note">{depth >= depthLimit ? t('mlt.depthLimit', { max: depthLimit }) : t('mlt.nodeLimit', { max: nodeLimit })}</span>}
        </div>
      )
    }
    const f = ds.features.find((x) => x.name === node.feature)
    return (
      <div className="ml-node is-question">
        <div className="ml-q">
          <span className="ml-q-mark" aria-hidden="true">?</span>
          <label className="ml-field">
            <span className="sr-only">{t('mlt.featureAria', { where: here })}</span>
            <select value={node.feature} aria-label={t('mlt.featureAria', { where: here })} onChange={(e) => set(path, (q) => ({ ...questionFor(ds, e.target.value), yes: q.yes, no: q.no }), null)}>
              {ds.features.map((x) => <option key={x.name} value={x.name}>{featureName(x, lang)}</option>)}
            </select>
          </label>
          {f?.kind === 'numeric' ? (
            <>
              <select value={node.op ?? '<='} aria-label={t('mlt.opAria', { where: here })} onChange={(e) => set(path, (q) => ({ ...q, op: e.target.value }), null)}>
                <option value="<=">{t('mlt.op.atMost')}</option>
                <option value=">">{t('mlt.op.moreThan')}</option>
              </select>
              <NumberField value={node.threshold} label={t('mlt.thresholdAria', { where: here })} onValue={(v) => set(path, (q) => ({ ...q, threshold: v }), null)} />
              {f.unit && <span className="ml-unit">{f.unit}</span>}
            </>
          ) : (
            <>
              <span>{t('mlt.is')}</span>
              <select value={node.category} aria-label={t('mlt.categoryAria', { where: here })} onChange={(e) => set(path, (q) => ({ ...q, category: e.target.value }), null)}>
                {f?.values.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </>
          )}
          <button type="button" className="task-mini" onClick={() => remove(path)} aria-label={t('mlt.removeAria', { where: here })}>{t('mlt.remove')}</button>
        </div>
        <div className="ml-branches">
          {['yes', 'no'].map((branch) => (
            <div key={branch} className={`ml-branch is-${branch}`}>
              <span className="ml-branch-tag">{t(branch === 'yes' ? 'ml.q.yes' : 'ml.q.no')}</span>
              {renderNode(node[branch], [...path, branch])}
            </div>
          ))}
        </div>
      </div>
    )
  }

  const lines = outlineLines(t, ds, tree, lang)
  return (
    <section className="ml-tree" aria-labelledby={`${uid}-h`}>
      <h3 id={`${uid}-h`}>{t('mlt.builderTitle')}</h3>
      <p className="task-hint-line">{t('mlt.builderHelp')}</p>
      {renderNode(tree, [])}
      <details className="ml-outline-box">
        <summary>{t('mlt.outlineTitle')}</summary>
        <Outline lines={lines} />
      </details>
    </section>
  )
}

/** A tree as a list of sentences, indented by depth: the text alternative to the diagram. */
export function Outline({ lines }) {
  const { t } = useTranslation()
  return (
    <ul className="ml-outline" aria-label={t('mlt.outlineLabel')}>
      {lines.map((l, i) => (
        <li key={i} style={{ paddingInlineStart: `${l.depth * 1.3}rem` }} className={`is-${l.kind}`}>
          <span className="sr-only">{t('ml.outline.level', { level: l.depth + 1 })} </span>
          {l.branch && <strong className="ml-outline-branch">{t(l.branch === 'yes' ? 'ml.q.yesColon' : 'ml.q.noColon')} </strong>}
          {l.text}
        </li>
      ))}
    </ul>
  )
}
