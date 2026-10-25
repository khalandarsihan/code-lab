import { useTranslation } from 'react-i18next'
import { codeBlocks } from '../courses/teacher.js'
import AnswerView from '../tasks/AnswerView.jsx'

/** The answer stored for an activity is JSON text; anything unreadable shows as no answer. */
function parseAnswer(code) {
  if (code && typeof code === 'object') return code
  try {
    const value = JSON.parse(code)
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

/**
 * A read-only view of a submitted answer. Code is shown with line numbers (not an editor: nothing here can be changed).
 * For an activity (`taskType` + its public `spec`) the answer is put into words.
 */
export default function CodeView({ runtime, code, taskType, spec }) {
  const { t } = useTranslation()
  if (taskType && taskType !== 'code' && spec) return <AnswerView type={taskType} spec={spec} answer={parseAnswer(code)} />
  const blocks = codeBlocks(runtime, code)
  return (
    <div className="code-view">
      {blocks.map((b) => (
        <figure key={b.label} className="code-block">
          <figcaption>{b.label}</figcaption>
          <pre tabIndex={0} aria-label={t('teacherHome.codeReadOnly', { label: b.label })}>
            <code>
              {b.text.split('\n').map((line, i) => (
                <span key={i} className="code-line">{line || ' '}</span>
              ))}
            </code>
          </pre>
        </figure>
      ))}
    </div>
  )
}
