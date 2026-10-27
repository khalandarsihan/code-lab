import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fitKnn, predictKnn } from '../checkers/ml/index.js'
import ChallengePanel, { ClassStatPanel } from '../ChallengePanel.jsx'
import { Live, Prompt, Verdict, useAnnouncer } from '../common.jsx'
import AccuracyMeter from '../ml/AccuracyMeter.jsx'
import BitSays from '../ml/BitSays.jsx'
import ConfusionMatrix from '../ml/ConfusionMatrix.jsx'
import DataTable from '../ml/DataTable.jsx'
import MlShape from '../ml/MlShape.jsx'
import ScatterPlot from '../ml/ScatterPlot.jsx'
import { captionOf, featureName, labelName } from '../ml/describe.js'
import '../ml/ml.css'

/**
 * ml_classify: teach a classifier. Pick an example from the pile and put it in a group (drag it, or choose the item and then the group from
 * the menu: the keyboard way). The model (k-nearest-neighbours) learns from exactly the examples taught, predicts the practice items live
 * and shows which taught examples decided each answer. Press Check to try the hidden test.
 */
export default function MlClassifyWorkspace({ spec, answer, onChange, feedback, lessonId, taskId, saved }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const uid = useId()
  const { message, say } = useAnnouncer()
  const ds = spec.dataset
  const taught = answer?.taught ?? {}
  const [active, setActive] = useState(null) // an item picked up (from the pile or from a group)
  const [menu, setMenu] = useState('')
  const [shown, setShown] = useState(null) // a practice item whose "why" is open
  const [tableOpen, setTableOpen] = useState(false)

  const classes = spec.classes.map((id) => ds.labels.find((l) => l.id === id))
  const groupIndex = Object.fromEntries(spec.classes.map((id, i) => [id, i]))
  const trainIds = ds.splits.train
  const byId = useMemo(() => new Map(ds.rows.map((r) => [r.id, r])), [ds])
  const pool = trainIds.map((id) => byId.get(id))
  const practice = (ds.splits.test ?? []).map((id) => byId.get(id))
  const inPile = pool.filter((r) => !taught[r.id])
  const taughtCount = pool.filter((r) => taught[r.id]).length

  const model = useMemo(
    () => fitKnn(ds.features, pool.filter((r) => taught[r.id]).map((r) => ({ id: r.id, x: r.x, y: taught[r.id] })), { ...spec.model, labelOrder: spec.classes }),
    [ds, spec.model, spec.classes, taught], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const predictions = useMemo(() => practice.map((row) => predictKnn(model, row.x)), [model]) // eslint-disable-line react-hooks/exhaustive-deps
  const rightCount = practice.filter((row, i) => predictions[i].label === row.y).length
  const shownIndex = shown ? practice.findIndex((r) => r.id === shown) : -1
  const nearIds = new Set(shownIndex >= 0 ? predictions[shownIndex].neighbours.map((n) => n.id) : [])

  const change = (patch) => onChange({ ...answer, taught, ...patch })
  const teach = (id, group) => {
    const next = { ...taught }
    if (group === null) delete next[id]
    else next[id] = group
    const caption = captionOf(byId.get(id), lang)
    change({ taught: next })
    setActive(null)
    setMenu('')
    say(group === null ? t('mlc.say.taken', { item: caption, count: Object.keys(next).length }) : t('mlc.say.taught', { item: caption, group: labelName(ds.labels.find((l) => l.id === group), lang), count: Object.keys(next).length }))
  }
  const pick = (id) => {
    setActive((a) => (a === id ? null : id))
    setMenu(taught[id] ?? '')
    say(t('mlc.say.picked', { item: captionOf(byId.get(id), lang) }))
  }
  const dropOn = (group) => (e) => {
    e.preventDefault()
    const id = e.dataTransfer?.getData('text/plain')
    if (id && trainIds.includes(id)) teach(id, group)
  }
  const allowDrop = (e) => e.preventDefault()

  const card = (row) => {
    const near = nearIds.has(row.id)
    return (
      <button
        key={row.id}
        type="button"
        className={`ml-card${active === row.id ? ' is-active' : ''}${near ? ' is-near' : ''}`}
        aria-pressed={active === row.id}
        draggable
        onDragStart={(e) => e.dataTransfer?.setData('text/plain', row.id)}
        onClick={() => pick(row.id)}
      >
        <MlShape shape={row.show?.shape} colour={row.show?.colour} size={row.show?.size} />
        <span className="ml-card-text">{captionOf(row, lang)}</span>
        {near && <span className="ml-near-tag">{t('mlc.nearTag')}</span>}
      </button>
    )
  }

  const goalRows = []
  const verdict = (rule) => feedback?.goals?.find((g) => g.rule === rule)
  const g = spec.goals ?? {}
  if (spec.hiddenCount > 0) goalRows.push({ rule: 'minAccuracy', text: feedback?.reveal ? t('mlc.goal.accuracyShown', { percent: feedback.reveal.minAccuracy, count: spec.hiddenCount }) : t('mlc.goal.accuracy', { count: spec.hiddenCount }) })
  if (g.minExamples !== undefined) goalRows.push({ rule: 'minExamples', text: t('mlc.goal.minExamples', { count: g.minExamples }) })
  if (g.maxExamples !== undefined) goalRows.push({ rule: 'maxExamples', text: t('mlc.goal.maxExamples', { count: g.maxExamples }) })
  if (g.minPerClass !== undefined) goalRows.push({ rule: 'minPerClass', text: t('mlc.goal.minPerClass', { count: g.minPerClass }) })
  if (g.findWrong) goalRows.push({ rule: 'findWrong', text: t('mlc.goal.findWrong') })

  const columns = [{ key: 'item', label: t('mlc.table.item') }, ...ds.features.map((f) => ({ key: f.name, label: featureName(f, lang), numeric: f.kind === 'numeric' })), { key: 'group', label: t('mlc.table.group') }]
  const tableRows = pool.map((r) => ({ id: r.id, cells: { item: captionOf(r, lang), ...Object.fromEntries(ds.features.map((f) => [f.name, r.x[f.name]])), group: taught[r.id] ? labelName(ds.labels.find((l) => l.id === taught[r.id]), lang) : t('mlc.table.notTaught') } }))

  const plotPoints = spec.plot
    ? [
        ...pool.map((r) => ({ id: r.id, x: r.x[spec.plot[0]], y: r.x[spec.plot[1]], name: captionOf(r, lang), group: taught[r.id] ? groupIndex[taught[r.id]] : undefined, state: nearIds.has(r.id) ? 'near' : taught[r.id] ? 'taught' : 'plain' })),
        ...practice.map((r, i) => ({ id: r.id, x: r.x[spec.plot[0]], y: r.x[spec.plot[1]], name: captionOf(r, lang), group: predictions[i].label ? groupIndex[predictions[i].label] : undefined, state: predictions[i].label !== r.y ? 'wrong' : 'test' })),
      ]
    : null
  const feature = (name) => featureName(ds.features.find((f) => f.name === name), lang)

  return (
    <div className="task-body ml-ws">
      <Prompt text={spec.prompt} />
      <BitSays mood={taughtCount === 0 ? 'wave' : 'happy'}>{taughtCount === 0 ? t('mlc.bit.start') : t('mlc.bit.going', { count: taughtCount })}</BitSays>
      <p className="task-hint-line">{t('mlc.how')}</p>

      <section className="ml-pile" aria-label={t('mlc.pile')} onDragOver={allowDrop} onDrop={dropOn(null)}>
        <h3>{t('mlc.pile')} <span className="ml-count">({inPile.length})</span></h3>
        <div className="ml-cards">{inPile.length === 0 ? <span className="task-empty">{t('mlc.pileEmpty')}</span> : inPile.map(card)}</div>
      </section>

      <div className="ml-groups">
        {classes.map((c) => {
          const members = pool.filter((r) => taught[r.id] === c.id)
          return (
            <section key={c.id} className="ml-group" aria-label={t('mlc.groupLabel', { name: labelName(c, lang) })} onDragOver={allowDrop} onDrop={dropOn(c.id)}>
              <h3>{labelName(c, lang)} <span className="ml-count">({members.length})</span></h3>
              <button type="button" className="task-mini ml-put" disabled={active === null || taught[active] === c.id} onClick={() => teach(active, c.id)} aria-label={t('mlc.putHere', { name: labelName(c, lang) })}>{t('mlc.putChosen')}</button>
              <div className="ml-cards">{members.length === 0 ? <span className="task-empty">{t('mlc.groupEmpty')}</span> : members.map(card)}</div>
            </section>
          )
        })}
      </div>

      <div className="ml-menu" role="group" aria-label={t('mlc.menuLabel')}>
        <p className="ml-menu-line" id={`${uid}-chosen`}>{active ? t('mlc.chosen', { item: captionOf(byId.get(active), lang) }) : t('mlc.chooseFirst')}</p>
        <label className="ml-menu-field">
          <span>{t('mlc.menuPut')}</span>
          <select value={menu} disabled={active === null} onChange={(e) => setMenu(e.target.value)} aria-describedby={`${uid}-chosen`}>
            <option value="">{t('mlc.menuPick')}</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{labelName(c, lang)}</option>)}
            {active && taught[active] && <option value="__back">{t('mlc.menuBack')}</option>}
          </select>
        </label>
        <button type="button" className="btn btn-small btn-primary" disabled={active === null || menu === ''} onClick={() => teach(active, menu === '__back' ? null : menu)}>{t('mlc.menuGo')}</button>
      </div>
      <p className={`ml-budget${g.maxExamples !== undefined && taughtCount > g.maxExamples ? ' is-over' : ''}`}>
        {g.maxExamples !== undefined ? t('mlc.budget', { count: taughtCount, max: g.maxExamples }) : t('mlc.taughtCount', { count: taughtCount })}
        {g.maxExamples !== undefined && taughtCount > g.maxExamples && <strong> {t('mlc.overBudget')}</strong>}
      </p>

      <section className="ml-predict" aria-label={t('mlc.predictTitle')}>
        <h3>{t('mlc.predictTitle')}</h3>
        <p className="task-hint-line">{t('mlc.predictHelp', { k: spec.model.k })}</p>
        <AccuracyMeter label={t('mlc.practiceAccuracy')} percent={practice.length ? Math.round((rightCount / practice.length) * 1000) / 10 : null} correct={rightCount} total={practice.length} />
        <ul className="ml-pred-list">
          {practice.map((row, i) => {
            const p = predictions[i]
            const right = p.label === row.y
            const said = p.label ? labelName(ds.labels.find((l) => l.id === p.label), lang) : t('mlc.noAnswer')
            return (
              <li key={row.id} className={`ml-pred${shown === row.id ? ' is-open' : ''}${right ? '' : ' is-wrong'}`}>
                <MlShape shape={row.show?.shape} colour={row.show?.colour} size={row.show?.size} />
                <div className="ml-pred-text">
                  <strong>{captionOf(row, lang)}</strong>
                  <span>{t('mlc.modelSays', { label: said })} · {t('mlc.reallyIs', { label: labelName(ds.labels.find((l) => l.id === row.y), lang) })}</span>
                </div>
                <Verdict ok={right} />
                <button type="button" className="task-mini" aria-pressed={shown === row.id} onClick={() => setShown((s) => (s === row.id ? null : row.id))}>{t('mlc.why')}</button>
                {g.findWrong && (
                  <button type="button" className="task-mini" aria-pressed={answer?.picked === row.id} onClick={() => { change({ picked: answer?.picked === row.id ? undefined : row.id }); say(t('mlc.say.picked', { item: captionOf(row, lang) })) }}>{t('mlc.pickTricky')}</button>
                )}
                {shown === row.id && (
                  <div className="ml-why" role="group" aria-label={t('mlc.whyLabel', { item: captionOf(row, lang) })}>
                    {p.neighbours.length === 0 ? <p>{t('mlc.whyNone')}</p> : (
                      <>
                        <p>{right ? t('mlc.whyRight', { count: p.neighbours.length }) : t('mlc.whyWrong', { count: p.neighbours.length })}</p>
                        <ol>{p.neighbours.map((n) => <li key={n.id}>{captionOf(byId.get(n.id), lang)} — {labelName(ds.labels.find((l) => l.id === n.label), lang)} <span className="ml-dist">({t('mlc.distance')} <bdi dir="ltr">{Math.round(n.distance * 100) / 100}</bdi>)</span></li>)}</ol>
                        {p.tie && <p className="muted">{t('mlc.tie')}</p>}
                      </>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {g.findWrong && <p className="task-hint-line">{answer?.picked ? t('mlc.pickedNote', { item: captionOf(byId.get(answer.picked), lang) }) : t('mlc.pickHelp')}</p>}
      </section>

      {plotPoints && (
        <ScatterPlot
          title={t('mlc.plotTitle')}
          xLabel={feature(spec.plot[0])}
          yLabel={feature(spec.plot[1])}
          xRange={rangeOf(ds, spec.plot[0], plotPoints, 'x')}
          yRange={rangeOf(ds, spec.plot[1], plotPoints, 'y')}
          points={plotPoints}
          groups={classes.map((c) => labelName(c, lang))}
          selectedId={shown ?? active}
          onSelect={(id) => (practice.some((r) => r.id === id) ? setShown(id) : pick(id))}
        />
      )}

      <section>
        <button type="button" className="btn btn-small" aria-expanded={tableOpen} onClick={() => setTableOpen((o) => !o)}>{tableOpen ? t('mlc.hideNumbers') : t('mlc.showNumbers')}</button>
        {tableOpen && <DataTable caption={t('mlc.table.caption')} columns={columns} rows={tableRows} selectedId={active} onSelect={pick} />}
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
        {spec.hiddenCount > 0 && !feedback && <p className="robot-hidden-note">{t('mlc.hiddenNote', { count: spec.hiddenCount })}</p>}
      </section>

      {feedback && (
        <section className="ml-result" aria-label={t('mlc.resultTitle')}>
          <h3>{t('mlc.resultTitle')}</h3>
          {feedback.hidden && (
            <>
              <AccuracyMeter label={t('mlc.hiddenAccuracy')} percent={feedback.hidden.accuracy} correct={feedback.hidden.correct} total={feedback.hidden.total} target={feedback.reveal?.minAccuracy} />
              <ConfusionMatrix labels={classes.map((c) => ({ id: c.id, name: labelName(c, lang) }))} counts={feedback.hidden.confusion.counts} unknown={feedback.hidden.confusion.unknown} title={t('mlc.matrixTitle')} />
            </>
          )}
          {feedback.wronglyTaught > 0 && <p className="task-note">{t('mlc.wronglyTaught', { count: feedback.wronglyTaught })}</p>}
          {feedback.picked && <p className="task-note" role="status">{feedback.picked.found ? t('mlc.pickedGood', { item: captionOf(byId.get(feedback.picked.id), lang) }) : t('mlc.pickedBad', { item: captionOf(byId.get(feedback.picked.id), lang) })}</p>}
        </section>
      )}
      <ChallengePanel spec={spec} type="ml_classify" feedback={feedback} />
      <ClassStatPanel spec={spec} type="ml_classify" lessonId={lessonId} taskId={taskId} value={feedback?.challenge?.value} passed={Boolean(feedback?.challenge?.stars >= 1 && feedback?.goals?.every((r) => r.ok))} saved={saved} />
      <Live message={message} visible={false} />
    </div>
  )
}

/** A range that holds every point and the feature's own min and max. */
function rangeOf(ds, name, points, axis) {
  const f = ds.features.find((x) => x.name === name)
  const values = points.map((p) => p[axis])
  const lo = Math.min(f?.min ?? Infinity, ...values)
  const hi = Math.max(f?.max ?? -Infinity, ...values)
  return lo === hi ? [lo - 1, hi + 1] : [lo, hi]
}
