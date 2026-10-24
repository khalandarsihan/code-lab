import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pseudoLesson, starterFor, taskIndexOf } from '../assessment/answers.js'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import Markup from '../components/Markup.jsx'
import Workspace from '../components/Workspace.jsx'
import { useRunner } from '../hooks/useRunner.js'
import { formatNumber } from '../i18n/format.js'

/**
 * One code task inside a test: the task text on the start side and the SAME workspace as in a lesson on the other.
 * Run always works. "Check my work" is shown only when the test allows it, hints only when it allows them,
 * and there is never a "Show solution".
 */
export default function CodeQuestion({ item, value, onChange, allowCheck, allowHints }) {
  const { t } = useTranslation()
  const lesson = useMemo(() => pseudoLesson(item), [item])
  const runner = useRunner(item.runtime, item.lessonId, lesson)
  const [outcome, setOutcome] = useState(null)
  const [checking, setChecking] = useState(false)
  const [hints, setHints] = useState(0)
  const [confirmReset, setConfirmReset] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)

  const onCheck = useCallback(async () => {
    setChecking(true)
    try {
      setOutcome(await runner.check(value, item.task.tests, { lesson, taskIndex: taskIndexOf(item) }))
    } finally {
      setChecking(false)
    }
  }, [runner, value, item, lesson])

  const results = outcome?.results
  const task = item.task

  return (
    <div className={`lab-main test-lab${fullscreen ? ' is-fullscreen' : ''}`}>
      <section className="task-panel" aria-label={t('tests.session.taskGuide')}>
        <div className="task-scroll">
          <h2 className="task-heading">{t('tests.session.question', { number: formatNumber(item.sequence) })}</h2>
          <p className="muted test-lab-marks">{t('tests.session.marks', { count: item.marks })}</p>
          <div className="instruction" {...(task.translated === false ? { lang: 'en', dir: 'ltr' } : {})}><Markup text={task.instruction} /></div>
          {task.translated === false && <p className="english-only"><span className="ds-badge ds-badge-neutral">{t('lab.englishOnly')}</span></p>}
          {task.example && (
            <div className="example">
              <div className="example-label">{t('tests.session.example')}</div>
              <pre><code>{task.example}</code></pre>
            </div>
          )}
          {!allowCheck && <p className="note-info">{t('tests.session.noCheck')}</p>}
          {allowCheck && (
            <>
              <button type="button" className="btn btn-primary btn-big" onClick={onCheck} disabled={checking}>
                {checking ? t('tests.session.checking') : t('tests.session.check')}
              </button>
              <div aria-live="polite" className="results-region">
                {results && (
                  <div className={`results ${results.every((r) => r.pass) ? 'results-pass' : 'results-fail'}`}>
                    <div className="results-title">{t('tests.session.checksPassed', { passed: results.filter((r) => r.pass).length, total: results.length })}</div>
                    <ul>
                      {results.map((r, i) => (
                        <li key={i} className={r.pass ? 'pass' : 'fail'}>
                          <span className="mark" aria-hidden="true">{r.pass ? '✓' : '✗'}</span>
                          <span><span className="sr-only">{r.pass ? t('tests.session.passed') : t('tests.session.notYet')}</span>{r.label}</span>
                        </li>
                      ))}
                    </ul>
                    {outcome.runError && <div className="note-error">{outcome.runError}</div>}
                  </div>
                )}
              </div>
            </>
          )}
          {allowHints && task.hints?.length > 0 && (
            <div className="help">
              {task.hints.slice(0, hints).map((h, i) => (
                <div key={i} className="hint"><strong>{t('tests.session.hint', { number: formatNumber(i + 1) })}</strong> <Markup text={h} /></div>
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
        <Workspace
          runtime={item.runtime}
          code={value}
          onCodeChange={onChange}
          lesson={lesson}
          runner={runner}
          fullscreen={fullscreen}
          onToggleFullscreen={() => setFullscreen((f) => !f)}
          onReset={() => setConfirmReset(true)}
        />
      </div>
      {confirmReset && (
        <ConfirmDialog
          title={t('tests.session.resetTitle')}
          message={t('tests.session.resetMessage')}
          confirmLabel={t('tests.session.resetConfirm')}
          cancelLabel={t('tests.session.resetCancel')}
          onConfirm={() => {
            setConfirmReset(false)
            onChange(starterFor(item))
          }}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </div>
  )
}
