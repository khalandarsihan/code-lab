import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fitIntents, matchRules, predictIntent } from '../checkers/ml/index.js'
import { cleanAnswer, runBoth } from '../checkers/ml_intent.js'
import { Live, Prompt, Verdict, useAnnouncer } from '../common.jsx'
import AccuracyMeter from '../ml/AccuracyMeter.jsx'
import BitSays from '../ml/BitSays.jsx'
import { labelName } from '../ml/describe.js'
import '../ml/ml.css'

const EMPTY = { rules: [], examples: {} }

/**
 * ml_intent: a school-help chatbot, rules versus learning. Part A: keyword rules in a table. Part B: example phrases for each intent, from
 * which a TF-IDF matcher learns. Both are tried on practice phrases side by side, and on hidden phrases when Check is pressed.
 */
export default function MlIntentWorkspace({ spec, answer, onChange, feedback }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const uid = useId()
  const { message, say } = useAnnouncer()
  const [tryText, setTryText] = useState('')
  const rules = answer?.rules ?? EMPTY.rules
  const examples = answer?.examples ?? EMPTY.examples
  const hasRules = spec.parts.includes('rules')
  const hasLearn = spec.parts.includes('learn')
  const intentName = (id) => (id ? labelName({ id, name: spec.intents.find((i) => i.id === id)?.name, ar: spec.intents.find((i) => i.id === id)?.ar }, lang) : t('mli.noAnswer'))
  const lim = spec.limits

  const cleaned = useMemo(() => cleanAnswer(spec, { rules, examples }), [spec, rules, examples])
  const both = useMemo(() => runBoth(spec, cleaned, spec.practice), [spec, cleaned])
  const model = useMemo(() => fitIntents(spec.intents.map((i) => ({ id: i.id, phrases: cleaned.examples[i.id] }))), [spec, cleaned])
  const tried = tryText.trim() ? { rules: matchRules(cleaned.rules, tryText), learn: predictIntent(model, tryText) } : null
  const rulesRight = spec.practice.filter((p, i) => both[i].rules === p.intent).length
  const learnRight = spec.practice.filter((p, i) => both[i].learn === p.intent).length
  const pct = (n) => Math.round((n / spec.practice.length) * 1000) / 10

  const change = (patch) => onChange({ rules, examples, ...patch })
  const setRule = (i, patch) => change({ rules: rules.map((r, k) => (k === i ? { ...r, ...patch } : r)) })
  const addRule = () => { change({ rules: [...rules, { keyword: '', intent: spec.intents[0].id }] }); say(t('mli.say.ruleAdded', { count: rules.length + 1 })) }
  const removeRule = (i) => { change({ rules: rules.filter((_, k) => k !== i) }); say(t('mli.say.ruleRemoved')) }
  const setPhrase = (id, i, text) => change({ examples: { ...examples, [id]: (examples[id] ?? []).map((p, k) => (k === i ? text : p)) } })
  const addPhrase = (id) => { change({ examples: { ...examples, [id]: [...(examples[id] ?? []), ''] } }); say(t('mli.say.phraseAdded', { intent: intentName(id) })) }
  const removePhrase = (id, i) => { change({ examples: { ...examples, [id]: (examples[id] ?? []).filter((_, k) => k !== i) } }); say(t('mli.say.phraseRemoved')) }

  const g = spec.goals ?? {}
  const verdict = (rule) => feedback?.goals?.find((x) => x.rule === rule)
  const goalRows = [
    ...(hasRules && g.minRules !== undefined ? [{ rule: 'minRules', text: t('mli.goal.minRules', { count: g.minRules }) }] : []),
    ...(hasLearn && g.minPhrasesPerIntent !== undefined ? [{ rule: 'minPhrasesPerIntent', text: t('mli.goal.minPhrases', { count: g.minPhrasesPerIntent }) }] : []),
    ...(g.learnBeatsRules ? [{ rule: 'learnBeatsRules', text: t('mli.goal.beats') }] : []),
    // the accuracy goals are only named after a Check (their numbers after passing)
    ...(feedback?.goals ?? []).filter((x) => x.rule === 'rulesAccuracy' || x.rule === 'learnAccuracy').map((x) => ({ rule: x.rule, text: x.rule === 'rulesAccuracy' ? (feedback.reveal?.rulesAccuracy !== undefined ? t('mli.goal.rulesShown', { percent: feedback.reveal.rulesAccuracy }) : t('mli.goal.rules')) : (feedback.reveal?.learnAccuracy !== undefined ? t('mli.goal.learnShown', { percent: feedback.reveal.learnAccuracy }) : t('mli.goal.learn')) })),
  ]

  return (
    <div className="task-body ml-ws">
      <Prompt text={spec.prompt} />
      <BitSays mood="happy">{hasRules && hasLearn ? t('mli.bit.both') : hasRules ? t('mli.bit.rules') : t('mli.bit.learn')}</BitSays>
      <p className="task-hint-line">{t('mli.privacy')}</p>

      {hasRules && (
        <section className="ml-part" aria-labelledby={`${uid}-a`}>
          <h3 id={`${uid}-a`}>{t('mli.partA')}</h3>
          <p className="task-hint-line">{t('mli.rulesHelp')}</p>
          {rules.length === 0 ? <p className="task-empty">{t('mli.noRules')}</p> : (
            <table className="ml-table ml-rules">
              <caption className="sr-only">{t('mli.rulesCaption')}</caption>
              <thead><tr><th scope="col">{t('mli.keyword')}</th><th scope="col">{t('mli.thenIntent')}</th><th scope="col"><span className="sr-only">{t('mli.removeRule')}</span></th></tr></thead>
              <tbody>
                {rules.map((r, i) => (
                  <tr key={i}>
                    <td><input type="text" maxLength={40} value={r.keyword} aria-label={t('mli.keywordAria', { number: i + 1 })} onChange={(e) => setRule(i, { keyword: e.target.value })} autoComplete="off" spellCheck="false" /></td>
                    <td>
                      <select value={r.intent} aria-label={t('mli.intentAria', { number: i + 1 })} onChange={(e) => setRule(i, { intent: e.target.value })}>
                        {spec.intents.map((it) => <option key={it.id} value={it.id}>{intentName(it.id)}</option>)}
                      </select>
                    </td>
                    <td><button type="button" className="task-mini" onClick={() => removeRule(i)} aria-label={t('mli.removeRuleAria', { number: i + 1 })}>{t('mli.remove')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <button type="button" className="btn btn-small" onClick={addRule} disabled={rules.length >= lim.maxRules}>{t('mli.addRule')}</button>
          <span className="ml-limit-note"> {t('mli.rulesCount', { count: rules.length, max: lim.maxRules })}</span>
        </section>
      )}

      {hasLearn && (
        <section className="ml-part" aria-labelledby={`${uid}-b`}>
          <h3 id={`${uid}-b`}>{t('mli.partB')}</h3>
          <p className="task-hint-line">{t('mli.learnHelp', { max: lim.maxPhrasesPerIntent })}</p>
          <div className="ml-intents">
            {spec.intents.map((it) => {
              const list = examples[it.id] ?? []
              return (
                <fieldset key={it.id} className="ml-intent">
                  <legend>{intentName(it.id)}</legend>
                  <p className="ml-reply">{t('mli.replyIs', { reply: it.reply })}</p>
                  {list.map((p, i) => (
                    <div key={i} className="ml-phrase">
                      <input type="text" maxLength={120} value={p} aria-label={t('mli.phraseAria', { intent: intentName(it.id), number: i + 1 })} onChange={(e) => setPhrase(it.id, i, e.target.value)} autoComplete="off" spellCheck="false" />
                      <button type="button" className="task-mini" onClick={() => removePhrase(it.id, i)} aria-label={t('mli.removePhraseAria', { intent: intentName(it.id), number: i + 1 })}>{t('mli.remove')}</button>
                    </div>
                  ))}
                  <button type="button" className="task-mini" onClick={() => addPhrase(it.id)} disabled={list.length >= lim.maxPhrasesPerIntent}>{t('mli.addPhrase')}</button>
                  <span className="ml-limit-note"> {t('mli.phraseCount', { count: list.length, max: lim.maxPhrasesPerIntent })}</span>
                </fieldset>
              )
            })}
          </div>
        </section>
      )}

      <section className="ml-try" aria-labelledby={`${uid}-t`}>
        <h3 id={`${uid}-t`}>{t('mli.tryTitle')}</h3>
        <label className="ml-menu-field">
          <span>{t('mli.tryLabel')}</span>
          <input type="text" maxLength={120} value={tryText} onChange={(e) => setTryText(e.target.value)} autoComplete="off" spellCheck="false" />
        </label>
        {tried ? (
          <div className="ml-side" aria-live="polite">
            {hasRules && <div className="ml-side-col"><h4>{t('mli.rulesSay')}</h4><p>{tried.rules.label ? <><strong>{intentName(tried.rules.label)}</strong> — {spec.intents.find((i) => i.id === tried.rules.label)?.reply}</> : <>{t('mli.noMatch')} {spec.fallback}</>}</p></div>}
            {hasLearn && (
              <div className="ml-side-col">
                <h4>{t('mli.learnSays')}</h4>
                <p>{tried.learn.label ? <><strong>{intentName(tried.learn.label)}</strong> — {spec.intents.find((i) => i.id === tried.learn.label)?.reply}</> : <>{t('mli.noMatch')} {spec.fallback}</>}</p>
                {tried.learn.shared.length > 0 && <p className="muted">{t('mli.becauseWords', { words: tried.learn.shared.slice(0, 4).map((s) => s.word).join(', ') })}</p>}
                <ul className="ml-scores">{tried.learn.scores.map((s) => <li key={s.intent}>{intentName(s.intent)}: <bdi dir="ltr">{Math.round(s.score * 100) / 100}</bdi></li>)}</ul>
              </div>
            )}
          </div>
        ) : <p className="task-hint-line">{t('mli.tryHelp')}</p>}
      </section>

      <section className="ml-practice" aria-labelledby={`${uid}-p`}>
        <h3 id={`${uid}-p`}>{t('mli.practiceTitle')}</h3>
        <div className="ml-side">
          {hasRules && <AccuracyMeter label={t('mli.rulesAccuracy')} percent={pct(rulesRight)} correct={rulesRight} total={spec.practice.length} />}
          {hasLearn && <AccuracyMeter label={t('mli.learnAccuracy')} percent={pct(learnRight)} correct={learnRight} total={spec.practice.length} />}
        </div>
        <div className="ml-table-wrap" tabIndex={0} role="region" aria-label={t('mli.practiceCaption')}>
          <table className="ml-table">
            <caption className="sr-only">{t('mli.practiceCaption')}</caption>
            <thead><tr><th scope="col">{t('mli.phrase')}</th><th scope="col">{t('mli.reallyAbout')}</th>{hasRules && <th scope="col">{t('mli.rulesSay')}</th>}{hasLearn && <th scope="col">{t('mli.learnSays')}</th>}</tr></thead>
            <tbody>
              {spec.practice.map((p, i) => (
                <tr key={i} className={hasRules && hasLearn && (both[i].rules === p.intent) !== (both[i].learn === p.intent) ? 'is-differs' : undefined}>
                  <th scope="row">{p.text}</th>
                  <td>{intentName(p.intent)}</td>
                  {hasRules && <td>{intentName(both[i].rules)} <Verdict ok={both[i].rules === p.intent} /></td>}
                  {hasLearn && <td>{intentName(both[i].learn)} <Verdict ok={both[i].learn === p.intent} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {hasRules && hasLearn && <p className="task-hint-line">{t('mli.differsNote')}</p>}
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
        {!feedback && <p className="robot-hidden-note">{t('mli.hiddenNote', { count: spec.hiddenCount })}</p>}
      </section>

      {feedback && !feedback.invalid && feedback.rules && (
        <section className="ml-result" aria-label={t('mli.resultTitle')}>
          <h3>{t('mli.resultTitle')}</h3>
          <div className="ml-side">
            {hasRules && <AccuracyMeter label={t('mli.hiddenRules')} percent={feedback.rules.accuracy} correct={feedback.rules.correct} total={feedback.hiddenTotal} target={feedback.reveal?.rulesAccuracy} />}
            {hasLearn && <AccuracyMeter label={t('mli.hiddenLearn')} percent={feedback.learn.accuracy} correct={feedback.learn.correct} total={feedback.hiddenTotal} target={feedback.reveal?.learnAccuracy} />}
          </div>
        </section>
      )}
      {feedback?.invalid && <p className="task-error" role="alert">{t('mli.invalid')}</p>}
      <Live message={message} visible={false} />
    </div>
  )
}
