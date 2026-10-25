import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { shuffled } from '../checkers/util.js'
import { Live, Prompt, Verdict, useAnnouncer, useSeed } from '../common.jsx'

/**
 * match: pair the items of two lists. With the keyboard (and a mouse): choose an item on the left, then choose its
 * match on the right. With a mouse you can also drag a right-hand item onto a left-hand one.
 */
export default function MatchWorkspace({ spec, answer, onChange, feedback, seed: seedProp }) {
  const { t } = useTranslation()
  const seed = useSeed(seedProp)
  const { message, say } = useAnnouncer()
  const [active, setActive] = useState(null) // index of the chosen left item
  const matches = answer?.matches ?? {}
  const rights = useMemo(() => shuffled(spec.rights, seed), [spec.rights, seed])
  const usedBy = Object.fromEntries(Object.entries(matches).map(([left, right]) => [right, Number(left)]))

  const assign = (leftIndex, right) => {
    const next = { ...matches }
    for (const [l, r] of Object.entries(next)) if (r === right) delete next[l] // a right item belongs to one left item
    next[String(leftIndex)] = right
    onChange({ matches: next })
    setActive(null)
    say(t('tasks.match.paired', { left: spec.left[leftIndex], right }))
  }
  const clear = (leftIndex) => {
    const next = { ...matches }
    delete next[String(leftIndex)]
    onChange({ matches: next })
    say(t('tasks.match.unpaired', { left: spec.left[leftIndex] }))
  }
  const pickLeft = (i) => {
    setActive((a) => (a === i ? null : i))
    say(active === i ? t('tasks.match.cancelled') : t('tasks.match.chosenLeft', { left: spec.left[i] }))
  }
  const pickRight = (right) => {
    if (active === null) return say(t('tasks.match.chooseLeftFirst'))
    assign(active, right)
  }

  return (
    <div className="task-body">
      <Prompt text={spec.prompt} />
      <p className="task-hint-line">{t('tasks.match.howTo')}</p>
      <div className="task-two-cols">
        <section aria-label={t('tasks.match.leftList')}>
          <ul className="task-list">
            {spec.left.map((left, i) => {
              const right = matches[String(i)]
              return (
                <li
                  key={i}
                  className={`task-row${active === i ? ' is-active' : ''}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    const dragged = e.dataTransfer?.getData('text/plain')
                    if (dragged && spec.rights.includes(dragged)) assign(i, dragged)
                  }}
                >
                  <button type="button" className="task-chip" aria-pressed={active === i} onClick={() => pickLeft(i)}>
                    {left}
                  </button>
                  <span className="task-arrow" aria-hidden="true">→</span>
                  <span className="task-slot">
                    {right !== undefined ? (
                      <>
                        <span className="task-chip is-placed">{right}</span>
                        <button type="button" className="task-mini" onClick={() => clear(i)} aria-label={t('tasks.match.remove', { left, right })}>×</button>
                      </>
                    ) : (
                      <span className="task-empty">{t('tasks.match.empty')}</span>
                    )}
                    <Verdict ok={feedback?.correct?.[i]} />
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
        <section aria-label={t('tasks.match.rightList')}>
          <ul className="task-list">
            {rights.map((right) => {
              const used = usedBy[right] !== undefined
              return (
                <li key={right}>
                  <button
                    type="button"
                    className={`task-chip${used ? ' is-used' : ''}`}
                    draggable
                    onDragStart={(e) => e.dataTransfer?.setData('text/plain', right)}
                    onClick={() => pickRight(right)}
                    aria-label={used ? t('tasks.match.usedItem', { right, left: spec.left[usedBy[right]] }) : right}
                  >
                    {right}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      </div>
      <Live message={message} />
    </div>
  )
}
