import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { measure, normalizePassage } from '../checkers/typing.js'
import { Live, Prompt, useAnnouncer } from '../common.jsx'

/**
 * typing: type the passage shown. Pasting and dropping text are blocked; the clock starts at the first character that
 * really arrives (holding Shift or any other modifier key alone does nothing). Arabic passages are laid out right to left.
 */
export default function TypingWorkspace({ spec, answer, onChange, feedback }) {
  const { t } = useTranslation()
  const { message, say } = useAnnouncer()
  const passage = useMemo(() => [...normalizePassage(spec.passage)], [spec.passage])
  const typed = answer?.typed ?? ''
  const typedChars = [...typed]
  const startedAt = useRef(null)
  const [blocked, setBlocked] = useState(false)
  const rtl = spec.language === 'ar'
  const done = typedChars.length >= passage.length

  useEffect(() => {
    if (typed === '') startedAt.current = null
  }, [typed])

  const live = measure(spec, { typed, elapsedMs: answer?.elapsedMs ?? 0 })

  const onInput = (e) => {
    const value = e.target.value
    const now = performance.now()
    if (startedAt.current === null && value !== '') startedAt.current = now - 1 // the first real character starts the clock
    const length = [...value].length
    if (length > passage.length) return // the rest is not part of the passage
    const elapsedMs = startedAt.current === null ? 0 : Math.max(1, Math.round(now - startedAt.current))
    onChange({ typed: value, elapsedMs })
    if (length >= passage.length) say(t('tasks.typing.finishedTyping'))
  }
  const refuse = (e) => {
    e.preventDefault()
    setBlocked(true)
    say(t('tasks.typing.noPaste'))
  }
  const restart = () => {
    startedAt.current = null
    onChange({ typed: '', elapsedMs: 0 })
    setBlocked(false)
    say(t('tasks.typing.restarted'))
  }

  return (
    <div className="task-body">
      <Prompt text={spec.prompt} />
      <p className="task-hint-line">{t('tasks.typing.howTo', { accuracy: spec.minAccuracy, ...(spec.minWpm ? { wpm: spec.minWpm } : {}) })}{spec.minWpm ? ` ${t('tasks.typing.speedGoal', { wpm: spec.minWpm })}` : ''}</p>
      <div className="task-passage" dir={rtl ? 'rtl' : 'ltr'} lang={spec.language} aria-label={t('tasks.typing.passage')} role="group">
        {passage.map((ch, i) => {
          const got = typedChars[i]
          const state = got === undefined ? (i === typedChars.length ? 'now' : 'todo') : got === ch ? 'ok' : 'bad'
          return (
            <span key={i} className={`task-char is-${state}`} aria-hidden="true">
              {ch === '\n' ? '↵\n' : ch}
            </span>
          )
        })}
        <span className="sr-only">{spec.passage}</span>
      </div>
      <label htmlFor="task-typing-input" className="task-label">{t('tasks.typing.yourTyping')}</label>
      <textarea
        id="task-typing-input"
        className="task-typing-input"
        dir={rtl ? 'rtl' : 'ltr'}
        lang={spec.language}
        rows={Math.min(8, Math.ceil(passage.length / 50) + 1)}
        value={typed}
        onChange={onInput}
        onPaste={refuse}
        onDrop={refuse}
        onBeforeInput={(e) => {
          if (['insertFromPaste', 'insertFromDrop', 'insertFromYank', 'insertReplacementText'].includes(e.nativeEvent?.inputType)) refuse(e)
        }}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        readOnly={done}
      />
      <p className="task-stats">
        <span>{t('tasks.typing.mistakes', { count: live.errors })}</span>
        {' · '}
        <span>{t('tasks.typing.progress', { done: Math.min(typedChars.length, passage.length), total: passage.length })}</span>
      </p>
      {blocked && <p className="task-note">{t('tasks.typing.noPaste')}</p>}
      {feedback && (
        <p className="task-result-line">
          {t('tasks.typing.result', { accuracy: feedback.accuracy, wpm: feedback.wpm })}
          {!feedback.completed && ` ${t('tasks.typing.notFinished')}`}
        </p>
      )}
      <button type="button" className="task-mini" onClick={restart}>{t('tasks.typing.restart')}</button>
      <Live message={message} visible={false} />
    </div>
  )
}
