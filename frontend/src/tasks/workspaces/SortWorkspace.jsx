import { ArrowDown, ArrowUp } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { shuffled } from '../checkers/util.js'
import FlowchartView from '../FlowchartView.jsx'
import { Live, Prompt, Verdict, useAnnouncer, useSeed } from '../common.jsx'

/** sort: put items in the right order (move up / down, or drag), or into named buckets (choose an item, then a bucket). */
export default function SortWorkspace(props) {
  return props.spec.mode === 'buckets' ? <Buckets {...props} /> : <Order {...props} />
}

function Order({ spec, answer, onChange, feedback, seed: seedProp }) {
  const { t } = useTranslation()
  const seed = useSeed(seedProp)
  const { message, say } = useAnnouncer()
  const start = useMemo(() => shuffled(spec.items, seed), [spec.items, seed])
  const order = answer?.order?.length === spec.items.length ? answer.order : start
  const [dragging, setDragging] = useState(null)
  // The shown order is the answer from the first moment (so Check always judges what is on the screen).
  useEffect(() => {
    if (answer?.order?.length !== spec.items.length) onChange({ order: start })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const move = (from, to) => {
    if (to < 0 || to >= order.length) return
    const next = [...order]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    onChange({ order: next })
    say(t('tasks.sort.moved', { item, position: to + 1, total: order.length }))
  }
  return (
    <div className="task-body">
      <Prompt text={spec.prompt} />
      {spec.figure && <FlowchartView figure={spec.figure} />}
      <p className="task-hint-line">{t('tasks.sort.howToOrder')}</p>
      <ol className="task-list task-ordered">
        {order.map((item, i) => (
          <li
            key={item}
            className={`task-row${dragging === i ? ' is-active' : ''}`}
            draggable
            onDragStart={() => setDragging(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (dragging !== null) move(dragging, i)
              setDragging(null)
            }}
            onDragEnd={() => setDragging(null)}
          >
            <span className="task-number" aria-hidden="true">{i + 1}</span>
            <span className="task-chip is-wide">{item}</span>
            <span className="task-buttons">
              <button type="button" className="task-mini" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={t('tasks.sort.moveUp', { item })}><ArrowUp size={16} aria-hidden="true" /></button>
              <button type="button" className="task-mini" onClick={() => move(i, i + 1)} disabled={i === order.length - 1} aria-label={t('tasks.sort.moveDown', { item })}><ArrowDown size={16} aria-hidden="true" /></button>
            </span>
            <Verdict ok={feedback?.positions?.[i]} />
          </li>
        ))}
      </ol>
      <Live message={message} />
    </div>
  )
}

function Buckets({ spec, answer, onChange, feedback, seed: seedProp }) {
  const { t } = useTranslation()
  const seed = useSeed(seedProp)
  const { message, say } = useAnnouncer()
  const [active, setActive] = useState(null)
  const placement = answer?.placement ?? {}
  const pile = useMemo(() => shuffled(spec.items, seed).filter((item) => placement[item] === undefined), [spec.items, seed, placement])
  const marks = Object.fromEntries((feedback?.items ?? []).map((m) => [m.item, m.correct]))
  const put = (item, bucket) => {
    const next = { ...placement }
    if (bucket === null) delete next[item]
    else next[item] = bucket
    onChange({ placement: next })
    setActive(null)
    say(bucket === null ? t('tasks.sort.backToPile', { item }) : t('tasks.sort.placed', { item, bucket }))
  }
  const choose = (item) => {
    setActive((a) => (a === item ? null : item))
    say(active === item ? t('tasks.sort.cancelled') : t('tasks.sort.chosenItem', { item }))
  }
  const chip = (item) => (
    <button
      key={item}
      type="button"
      className={`task-chip${active === item ? ' is-active' : ''}`}
      aria-pressed={active === item}
      draggable
      onDragStart={(e) => e.dataTransfer?.setData('text/plain', item)}
      onClick={() => choose(item)}
    >
      {item}
      <Verdict ok={marks[item]} />
    </button>
  )
  const drop = (bucket) => (e) => {
    e.preventDefault()
    const item = e.dataTransfer?.getData('text/plain')
    if (item && spec.items.includes(item)) put(item, bucket)
  }
  return (
    <div className="task-body">
      <Prompt text={spec.prompt} />
      {spec.figure && <FlowchartView figure={spec.figure} />}
      <p className="task-hint-line">{t('tasks.sort.howToBuckets')}</p>
      <section className="task-pile" aria-label={t('tasks.sort.pile')} onDragOver={(e) => e.preventDefault()} onDrop={drop(null)}>
        <h3>{t('tasks.sort.pile')}</h3>
        <div className="task-chips">
          {pile.length === 0 ? <span className="task-empty">{t('tasks.sort.pileEmpty')}</span> : pile.map(chip)}
        </div>
      </section>
      <div className="task-buckets">
        {spec.buckets.map((bucket) => (
          <section key={bucket} className="task-bucket" aria-label={bucket} onDragOver={(e) => e.preventDefault()} onDrop={drop(bucket)}>
            <h3>{bucket}</h3>
            <button type="button" className="task-mini task-put" disabled={active === null} onClick={() => put(active, bucket)} aria-label={t('tasks.sort.putHere', { bucket })}>
              {t('tasks.sort.putChosen')}
            </button>
            <div className="task-chips">
              {spec.items.filter((item) => placement[item] === bucket).map(chip)}
            </div>
          </section>
        ))}
      </div>
      {active !== null && placement[active] !== undefined && (
        <button type="button" className="task-mini" onClick={() => put(active, null)}>{t('tasks.sort.takeBack', { item: active })}</button>
      )}
      <Live message={message} />
    </div>
  )
}
