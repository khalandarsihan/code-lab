import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Live, Prompt, Verdict, useAnnouncer } from '../common.jsx'
import BitSays from '../ml/BitSays.jsx'
import '../ml/ml.css'
import McqWorkspace from './McqWorkspace.jsx'

const VERDICTS = ['correct', 'incorrect', 'unknown']

/**
 * ai_check: can we trust this AI answer? An INVENTED answer, clearly labelled, is split into claims. The student marks each claim as correct,
 * incorrect or cannot tell, then chooses how they would check it. No real AI, no real person's words, nothing live.
 */
export default function AiCheckWorkspace({ spec, answer, onChange, feedback, seed }) {
  const { t } = useTranslation()
  const uid = useId()
  const { message, say } = useAnnouncer()
  const verdicts = answer?.verdicts ?? {}
  const how = answer?.how ?? { selected: [] }
  const result = (id) => feedback?.claims?.find((c) => c.id === id)
  const set = (id, v) => { onChange({ ...answer, verdicts: { ...verdicts, [id]: v }, how }); say(t('aic.say.marked', { number: spec.claims.findIndex((c) => c.id === id) + 1, verdict: t(`aic.verdict.${v}`) })) }

  return (
    <div className="task-body ml-ws">
      <Prompt text={spec.prompt} />
      <BitSays mood="thinking">{t('aic.bit')}</BitSays>
      <section className="ml-aicard" aria-labelledby={`${uid}-label`}>
        <p className="task-mock-badge" id={`${uid}-label`}>{t('aic.label')}</p>
        <p className="ml-asked"><span className="ml-asked-tag">{t('aic.asked')}</span> “{spec.asked}”</p>
        <ol className="ml-claims">
          {spec.claims.map((c, i) => {
            const r = result(c.id)
            return (
              <li key={c.id} className={r ? (r.ok ? 'is-ok' : 'is-bad') : undefined}>
                <fieldset>
                  <legend><span className="ml-claim-no">{t('aic.claim', { number: i + 1 })}</span> {c.text}</legend>
                  <div className="ml-verdicts" role="radiogroup" aria-label={t('aic.markAria', { number: i + 1 })}>
                    {VERDICTS.map((v) => (
                      <label key={v} className={`task-option${verdicts[c.id] === v ? ' is-chosen' : ''}`}>
                        <input type="radio" name={`${uid}-${c.id}`} checked={verdicts[c.id] === v} onChange={() => set(c.id, v)} />
                        <span>{t(`aic.verdict.${v}`)}</span>
                      </label>
                    ))}
                  </div>
                  {r && r.answered && (
                    <p className="ml-claim-feedback"><Verdict ok={r.ok} /> {r.ok ? <>{t('aic.right')} {r.reason}</> : t('aic.lookAgain')}</p>
                  )}
                  {r && !r.answered && <p className="ml-claim-feedback">{t('aic.notMarked')}</p>}
                </fieldset>
              </li>
            )
          })}
        </ol>
      </section>
      <section aria-label={t('aic.howTitle')}>
        <h3>{t('aic.howTitle')}</h3>
        <McqWorkspace spec={spec.how} answer={how} onChange={(next) => onChange({ ...answer, verdicts, how: next })} feedback={feedback?.how?.answered ? { explanation: feedback.how.explanation, answered: true } : undefined} seed={seed} />
      </section>
      <Live message={message} visible={false} />
    </div>
  )
}
