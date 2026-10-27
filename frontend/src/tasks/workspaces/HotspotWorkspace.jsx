import { useTranslation } from 'react-i18next'
import { Live, Prompt, Verdict, useAnnouncer } from '../common.jsx'

const LABELLED = ['from', 'sender', 'subject', 'address', 'bench', 'floor', 'wall', 'robot']

/**
 * hotspot: a MOCK message or web page made of plain text segments. Every segment is a toggle button; nothing is a real
 * link, nothing is loaded from the network, and no brand is used. The student marks the warning signs.
 */
export default function HotspotWorkspace({ spec, answer, onChange, feedback }) {
  const { t } = useTranslation()
  const { message, say } = useAnnouncer()
  const selected = answer?.selected ?? []
  const marks = Object.fromEntries((feedback?.feedback ?? []).map((f) => [f.id, f]))
  const toggle = (segment) => {
    const on = selected.includes(segment.id)
    onChange({ selected: on ? selected.filter((id) => id !== segment.id) : [...selected, segment.id] })
    say(on ? t('tasks.hotspot.unmarked', { text: segment.text }) : t('tasks.hotspot.marked', { text: segment.text }))
  }
  // Consecutive segments with the same part share one row.
  const rows = []
  for (const segment of spec.segments) {
    const part = segment.part ?? 'body'
    const last = rows[rows.length - 1]
    if (last && last.part === part) last.segments.push(segment)
    else rows.push({ part, segments: [segment] })
  }
  return (
    <div className="task-body">
      <Prompt text={spec.prompt} />
      <p className="task-hint-line">{t('tasks.hotspot.howTo')}</p>
      <div className={`task-mock mock-${spec.kind}`} role="group" aria-label={t(`tasks.hotspot.kind.${spec.kind}`)}>
        <div className="task-mock-badge">{t('tasks.hotspot.pretend')}</div>
        {rows.map((row, r) => (
          <div key={r} className={`task-mock-row part-${row.part}`}>
            {LABELLED.includes(row.part) && <span className="task-mock-label">{t(`tasks.hotspot.part.${row.part}`)}</span>}
            <span className="task-mock-segments">
              {row.segments.map((segment) => {
                const on = selected.includes(segment.id)
                return (
                  <button
                    key={segment.id}
                    type="button"
                    className={`task-segment${on ? ' is-marked' : ''}`}
                    aria-pressed={on}
                    onClick={() => toggle(segment)}
                  >
                    {on && <span aria-hidden="true" className="task-flag">⚑ </span>}
                    {segment.text}
                  </button>
                )
              })}
            </span>
          </div>
        ))}
      </div>
      {feedback && (
        <section className="task-why" aria-label={t('tasks.hotspot.whyTitle')}>
          <h3>{t('tasks.hotspot.whyTitle')}</h3>
          <ul>
            {feedback.feedback.map((f) => {
              const segment = spec.segments.find((s) => s.id === f.id)
              return (
                <li key={f.id}>
                  <Verdict ok={f.correct} /> <q>{segment?.text}</q>{' '}
                  {f.correct ? f.reason : t('tasks.hotspot.looksFine', { reason: f.reason || t('tasks.hotspot.noReason') })}
                </li>
              )
            })}
          </ul>
          {feedback.missed > 0 && <p>{t('tasks.hotspot.missed', { count: feedback.missed })}</p>}
        </section>
      )}
      <Live message={message} visible={false} />
    </div>
  )
}
