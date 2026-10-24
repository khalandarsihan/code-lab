import { useTranslation } from 'react-i18next'
import { codeBlocks } from '../courses/teacher.js'

/** A read-only view of submitted code, with line numbers. Not an editor: nothing here can be changed. */
export default function CodeView({ runtime, code }) {
  const { t } = useTranslation()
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
