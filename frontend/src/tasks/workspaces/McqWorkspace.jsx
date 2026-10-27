import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { shuffled } from '../checkers/util.js'
import FlowchartView from '../FlowchartView.jsx'
import RichText from '../RichText.jsx'
import { Live, useAnnouncer, useSeed } from '../common.jsx'

/** mcq: one answer (radio buttons) or several (check boxes). The options are shuffled; the answer holds the original positions. */
export default function McqWorkspace({ spec, answer, onChange, feedback, seed: seedProp }) {
  const { t } = useTranslation()
  const name = useId()
  const seed = useSeed(seedProp)
  const { message, say } = useAnnouncer()
  const order = useMemo(() => (spec.shuffle === false ? spec.options.map((_, i) => i) : shuffled(spec.options.map((_, i) => i), seed)), [spec, seed])
  const selected = answer?.selected ?? []
  const toggle = (index) => {
    if (spec.multiple) {
      const next = selected.includes(index) ? selected.filter((i) => i !== index) : [...selected, index]
      onChange({ selected: next })
      say(selected.includes(index) ? t('tasks.mcq.unticked', { option: spec.options[index] }) : t('tasks.mcq.ticked', { option: spec.options[index] }))
    } else {
      onChange({ selected: [index] })
      say(t('tasks.mcq.chosen', { option: spec.options[index] }))
    }
  }
  const labelId = `${name}-q`
  return (
    <div className="task-body">
      {spec.figure && <FlowchartView figure={spec.figure} />}
      <div id={labelId} className="task-question"><RichText text={spec.question} /></div>
      <p className="task-hint-line">{spec.multiple ? t('tasks.mcq.chooseMany') : t('tasks.mcq.chooseOne')}</p>
      <div role={spec.multiple ? 'group' : 'radiogroup'} aria-labelledby={labelId} className="task-options">
        {order.map((index, n) => {
          const on = selected.includes(index)
          return (
            <label key={index} className={`task-option${on ? ' is-chosen' : ''}`}>
              <input type={spec.multiple ? 'checkbox' : 'radio'} name={name} checked={on} onChange={() => toggle(index)} />
              <span className="task-option-letter" aria-hidden="true">{String.fromCharCode(65 + n)}</span>
              <span>{spec.options[index]}</span>
            </label>
          )
        })}
      </div>
      {feedback?.explanation && (
        <div className={`task-explain${feedback.answered ? '' : ' is-empty'}`}>
          <strong>{t('tasks.mcq.explanation')}</strong>
          <RichText text={feedback.explanation} />
        </div>
      )}
      <Live message={message} visible={false} />
    </div>
  )
}
