import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * Right/wrong marker that never relies on colour: a symbol AND a word for screen readers, and the shape differs
 * (tick, cross, dash). `state` is true, false, or null/undefined for "not checked".
 */
export function Verdict({ ok }) {
  const { t } = useTranslation()
  if (ok === null || ok === undefined) return null
  return (
    <span className={`task-verdict ${ok ? 'is-ok' : 'is-bad'}`}>
      <span aria-hidden="true">{ok ? '✓' : '✗'}</span>
      <span className="sr-only">{ok ? t('tasks.common.correct') : t('tasks.common.notYet')}</span>
    </span>
  )
}

/**
 * A polite live region. Call `say(text)` to announce a change to screen readers; the text is also shown, small, for
 * everybody (so the announcement is not hidden information). The same message twice in a row is still announced.
 */
export function useAnnouncer() {
  const [message, setMessage] = useState('')
  const toggle = useRef(false)
  const say = (text) => {
    toggle.current = !toggle.current
    setMessage(toggle.current ? text : `${text} `)
  }
  return { message, say }
}

export function Live({ message, visible = true }) {
  return (
    <div className={visible ? 'task-live' : 'sr-only'} role="status" aria-live="polite" aria-atomic="true">
      {message}
    </div>
  )
}

/** The prompt line under the toolbar. */
export function Prompt({ text }) {
  return text ? <p className="task-prompt">{text}</p> : null
}

/** A seed that stays the same while the task is on screen (so shuffled options do not jump around), new for each visit. */
export function useSeed(initial) {
  const [seed] = useState(() => initial ?? (Math.floor(Math.random() * 2 ** 31) || 1))
  return seed
}

/** Focus the element when `flag` turns true (used after a Check so the feedback is read). */
export function useFocusOn(flag) {
  const ref = useRef(null)
  useEffect(() => {
    if (flag) ref.current?.focus({ preventScroll: false })
  }, [flag])
  return ref
}
