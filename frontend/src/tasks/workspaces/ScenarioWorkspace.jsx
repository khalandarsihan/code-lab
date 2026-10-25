import { RotateCcw } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import RichText from '../RichText.jsx'
import { Live, useAnnouncer } from '../common.jsx'

/**
 * scenario: a short branching story. The page knows the story text and the choices; whether a choice was safe, and
 * what to say about it, comes back from the checker after the student picks (so it cannot be read beforehand).
 */
export default function ScenarioWorkspace({ spec, answer, onChange, feedback, onCheck, checking }) {
  const { t } = useTranslation()
  const { message, say } = useAnnouncer()
  const path = answer?.path ?? []
  const headingRef = useRef(null)

  // Walk the story along the path.
  const visited = [{ id: spec.start, node: spec.nodes[spec.start] }]
  for (const index of path) {
    const last = visited[visited.length - 1].node
    const choice = last?.choices?.[index]
    if (!choice || !spec.nodes[choice.next]) break
    visited.push({ id: choice.next, node: spec.nodes[choice.next], via: choice })
  }
  const current = visited[visited.length - 1].node
  const steps = feedback?.steps ?? []
  const ended = Boolean(current.end)

  useEffect(() => {
    if (path.length > 0) headingRef.current?.focus()
  }, [path.length])

  useEffect(() => {
    if (feedback?.steps?.length) {
      const last = feedback.steps[feedback.steps.length - 1]
      say(`${last.safe ? t('tasks.scenario.safeChoice') : t('tasks.scenario.unsafeChoice')}. ${last.feedback}${feedback.complete ? ` ${feedback.ending === 'safe' ? t('tasks.scenario.endSafe') : t('tasks.scenario.endUnsafe')}` : ''}`)
    }
  }, [feedback]) // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (index) => {
    const next = { path: [...path, index] }
    onChange(next)
    onCheck?.(next)
  }
  const restart = () => {
    onChange({ path: [] })
    say(t('tasks.scenario.restarted'))
  }

  return (
    <div className="task-body">
      {spec.title && <h3 className="task-scenario-title">{spec.title}</h3>}
      <ol className="task-story">
        {visited.map(({ id, node, via }, i) => {
          const step = steps[i] // feedback for the choice that LED to the next node is steps[i]
          const isCurrent = i === visited.length - 1
          return (
            <li key={`${id}-${i}`} className="task-story-node">
              <div tabIndex={isCurrent ? -1 : undefined} ref={isCurrent ? headingRef : undefined} className="task-story-text">
                <RichText text={node.text} />
              </div>
              {!isCurrent && visited[i + 1].via && (
                <p className="task-story-choice">
                  <span className="task-story-you">{t('tasks.scenario.youChose')}</span> {visited[i + 1].via.label}
                </p>
              )}
              {!isCurrent && step && (
                <p className={`task-story-feedback ${step.safe ? 'is-safe' : 'is-unsafe'}`}>
                  <strong>{step.safe ? `✓ ${t('tasks.scenario.safeChoice')}` : `! ${t('tasks.scenario.unsafeChoice')}`}</strong> {step.feedback}
                </p>
              )}
            </li>
          )
        })}
      </ol>
      {!ended && (
        <div className="task-choices" role="group" aria-label={t('tasks.scenario.whatNext')}>
          {current.choices.map((choice, index) => (
            <button key={index} type="button" className="task-choice" disabled={checking} onClick={() => choose(index)}>
              {choice.label}
            </button>
          ))}
        </div>
      )}
      {ended && feedback?.complete && (
        <div className={`task-ending ${feedback.ending === 'safe' ? 'is-safe' : 'is-unsafe'}`}>
          <strong>{feedback.ending === 'safe' ? `✓ ${t('tasks.scenario.endSafe')}` : `! ${t('tasks.scenario.endUnsafe')}`}</strong>
        </div>
      )}
      {path.length > 0 && (
        <button type="button" className="task-mini" onClick={restart}>
          <RotateCcw size={14} aria-hidden="true" /> {t('tasks.scenario.restart')}
        </button>
      )}
      <Live message={message} visible={false} />
    </div>
  )
}
