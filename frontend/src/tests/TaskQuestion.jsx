import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { checkTaskAnswer } from '../adapters/taskAdapter.js'
import { emptyAnswer } from '../tasks/checkers/index.js'
import RichText from '../tasks/RichText.jsx'
import TaskWorkspace, { TaskToolbar } from '../tasks/TaskWorkspace.jsx'
import { formatNumber } from '../i18n/format.js'

/**
 * One activity (quiz, match, sort, ...) inside a test. Same layout as a code question: the task text on the start side,
 * the activity on the other. "Check my answer" is shown only when the test allows checking, hints only when it allows
 * them, and there is never a "Show solution". The answer is saved by the page (autosave) like any other.
 */
export default function TaskQuestion({ item, value, onChange, allowCheck, allowHints }) {
  const { t } = useTranslation()
  const [feedback, setFeedback] = useState(undefined)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [checking, setChecking] = useState(false)
  const [hints, setHints] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const [resets, setResets] = useState(0)
  const task = item.task

  const check = useCallback(
    async (override) => {
      setChecking(true)
      setError(null)
      try {
        const res = await checkTaskAnswer({ lesson: { id: item.lessonId }, task: { ...task, type: item.taskType, spec: item.spec }, answer: override ?? value })
        setFeedback(res.details)
        if (res.details?.complete !== false) setResult(res)
      } catch (e) {
        setError(e?.message || t('tasks.result.checkFailed'))
      } finally {
        setChecking(false)
      }
    },
    [item, task, value, t],
  )

  return (
    <div className={`lab-main test-lab${fullscreen ? ' is-fullscreen' : ''}`}>
      <section className="task-panel" aria-label={t('tests.session.taskGuide')}>
        <div className="task-scroll">
          <h2 className="task-heading">{t('tests.session.question', { number: formatNumber(item.sequence) })}</h2>
          <p className="muted test-lab-marks">{t('tests.session.marks', { count: item.marks })}</p>
          <div className="instruction" {...(task.translated === false ? { lang: 'en', dir: 'ltr' } : {})}><RichText text={task.instruction} /></div>
          {!allowCheck && <p className="note-info">{t('tests.session.noCheck')}</p>}
          {allowCheck && (
            <>
              <button type="button" className="btn btn-primary btn-big" onClick={() => check()} disabled={checking}>
                {checking ? t('tests.session.checking') : t('tasks.test.check')}
              </button>
              <div aria-live="polite" className="results-region">
                {error && <div className="note-error" role="alert">{error}</div>}
                {result && (
                  <div className={`results ${result.passed ? 'results-pass' : 'results-fail'}`}>
                    <div className="results-title"><span aria-hidden="true">{result.passed ? '✓ ' : '✗ '}</span>{result.passed ? t('tasks.result.passed') : t('tasks.result.notYet')}</div>
                  </div>
                )}
              </div>
            </>
          )}
          {allowHints && task.hints?.length > 0 && (
            <div className="help">
              {task.hints.slice(0, hints).map((h, i) => (
                <div key={i} className="hint"><strong>{t('tests.session.hint', { number: formatNumber(i + 1) })}</strong> <RichText text={h} /></div>
              ))}
              {hints < task.hints.length && (
                <button type="button" className="btn" onClick={() => setHints((n) => n + 1)}>
                  {hints === 0 ? t('tests.session.showHint') : t('tests.session.showAnotherHint')}
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      <div id="workspace" className={`workspace-panel${fullscreen ? ' fullscreen' : ''}`}>
        <TaskWorkspace
          key={`${item.id}-${resets}`}
          type={item.taskType}
          spec={item.spec}
          answer={value}
          onChange={onChange}
          feedback={allowCheck ? feedback : undefined}
          onCheck={allowCheck ? check : undefined}
          checking={checking}
          toolbar={
            <TaskToolbar
              fullscreen={fullscreen}
              onToggleFullscreen={() => setFullscreen((f) => !f)}
              onReset={() => {
                onChange(emptyAnswer(item.taskType, item.spec))
                setResets((n) => n + 1)
                setFeedback(undefined)
                setResult(null)
              }}
            />
          }
        />
      </div>
    </div>
  )
}
