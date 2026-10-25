import { Eye, EyeOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { evaluateRules, strengthOf } from '../checkers/passwordmeter.js'
import { Live, Prompt, Verdict, useAnnouncer } from '../common.jsx'

/**
 * passwordmeter: a practice strength meter. The password lives ONLY in this component's state: it is never put into the
 * answer, never stored (no localStorage, no draft, no autosave) and never sent. What the page reports is which rules it
 * satisfies. The field asks the browser not to remember it.
 */
export default function PasswordMeterWorkspace({ spec, onChange, feedback }) {
  const { t } = useTranslation()
  const { message, say } = useAnnouncer()
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const last = useRef('')
  const length = [...password].length
  const rules = evaluateRules(password, spec)
  const level = strengthOf(rules, length)
  const allMet = spec.required.every((r) => rules[r])

  useEffect(() => {
    // Only the rule results leave this component.
    onChange(length === 0 ? { rules: {}, passed: false } : { rules: Object.fromEntries(spec.required.map((r) => [r, rules[r]])), passed: allMet })
    const summary = length === 0 ? '' : allMet ? t('tasks.password.allMet') : t(`tasks.password.level.${level}`)
    if (summary && summary !== last.current) say(summary)
    last.current = summary
  }, [password]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => setPassword(''), [])
  const marks = feedback?.rules

  return (
    <div className="task-body task-password">
      <Prompt text={spec.prompt} />
      <p className="task-note task-privacy">{t('tasks.password.privacy')}</p>
      {spec.avoid.length > 0 && <p className="task-hint-line">{t('tasks.password.avoid', { words: spec.avoid.join(', ') })}</p>}
      <div className="task-password-row">
        <label htmlFor="task-password-input" className="task-label">{t('tasks.password.label')}</label>
        <div className="task-password-field" dir="ltr">
          <input
            id="task-password-input"
            type={shown ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            data-lpignore="true"
            data-1p-ignore="true"
            maxLength={64}
            aria-describedby="task-password-rules"
          />
          <button type="button" className="task-mini" onClick={() => setShown((s) => !s)} aria-pressed={shown} aria-label={shown ? t('tasks.password.hide') : t('tasks.password.show')}>
            {shown ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          </button>
        </div>
      </div>
      <div className="task-meter" role="meter" aria-label={t('tasks.password.meterLabel')} aria-valuemin={0} aria-valuemax={3} aria-valuenow={{ empty: 0, weak: 1, fair: 2, strong: 3 }[level]} aria-valuetext={t(`tasks.password.level.${level}`)}>
        <div className={`task-meter-bar is-${level}`} />
        <span className="task-meter-text">{t(`tasks.password.level.${level}`)}</span>
      </div>
      <ul id="task-password-rules" className="task-rules" aria-label={t('tasks.password.rulesTitle')}>
        {spec.required.map((rule) => (
          <li key={rule} className={rules[rule] && length > 0 ? 'is-met' : ''}>
            <span aria-hidden="true">{rules[rule] && length > 0 ? '✓' : '○'}</span>
            <span className="sr-only">{rules[rule] && length > 0 ? t('tasks.password.met') : t('tasks.password.notMet')}</span>{' '}
            {t(`tasks.password.rule.${rule}`, { count: spec.minLength })}
            {marks && <Verdict ok={marks[rule]} />}
          </li>
        ))}
      </ul>
      <Live message={message} visible={false} />
    </div>
  )
}
