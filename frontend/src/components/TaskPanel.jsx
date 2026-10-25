import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Markup from './Markup.jsx'
import AnswerView from '../tasks/AnswerView.jsx'
import RichText from '../tasks/RichText.jsx'
import Badge from '../ui/Badge.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'

export default function TaskPanel({
  lesson, taskIndex, task, taskProgress, outcome, checking,
  onCheck, onPrev, onNext, onRevealHint, onUseSolution, onSolutionViewed, onRevealSolution, saveState,
  lessonComplete, nextLesson, onOpenLesson, onOpenLessons, onBackToCourse,
}) {
  const { t } = useTranslation()
  const [confirmSolution, setConfirmSolution] = useState(false)
  const [solution, setSolution] = useState(null) // text/object once revealed; the server only sends it on request
  const [solutionError, setSolutionError] = useState(null)
  const headingRef = useRef(null)
  const isCode = lesson.runtime === 'python' || lesson.runtime === 'sql'
  const activity = Boolean(task.type) && task.type !== 'code'
  const Text = activity ? RichText : Markup // activity text goes through the safe subset renderer

  useEffect(() => {
    setSolution(null)
    setSolutionError(null)
    headingRef.current?.focus({ preventScroll: true })
  }, [task.id])

  const passed = taskProgress?.status === 'passed'
  const hintsShown = taskProgress?.hintsUsed ?? 0
  const isLast = taskIndex === lesson.tasks.length - 1
  const results = outcome?.results
  const allPass = results?.length > 0 && results.every((r) => r.pass)
  const solutionText = solution == null || activity ? '' : typeof solution === 'string'
    ? solution
    : Object.entries(solution).filter(([, v]) => v.trim()).map(([k, v]) => `/* ${k.toUpperCase()} */\n${v}`).join('\n')

  return (
    <section className="task-panel" aria-label={t('lab.taskGuide')}>
      <div className="task-scroll">
        {lesson.support_note && (
          <aside className="support-note" aria-label={t('lab.supportNoteLabel')}>
            <strong aria-hidden="true">♥ </strong><Text text={lesson.support_note} />
          </aside>
        )}
        {taskIndex === 0 && lesson.story && <div className="story"><Text text={lesson.story} /></div>}

        <h2 ref={headingRef} tabIndex={-1} className="task-heading">
          {t('lab.task', { number: taskIndex + 1 })}
          {passed && <span className="badge-pass"> {t('lab.done')}</span>}
        </h2>
        <div className="instruction" {...(task.translated === false ? { lang: 'en', dir: 'ltr' } : {})}><Text text={task.instruction} /></div>
        {task.translated === false && <p className="english-only"><Badge tone="neutral">{t('lab.englishOnly')}</Badge></p>}

        {task.example && (
          <div className="example">
            <div className="example-label">{t('lab.example')}</div>
            <pre><code>{task.example}</code></pre>
          </div>
        )}

        <button className="btn btn-primary btn-big" onClick={onCheck} disabled={checking}>
          {checking ? t('lab.checking') : t('lab.check')}
        </button>
        <SaveNote state={saveState} />

        <div aria-live="polite" className="results-region">
          {outcome?.taskError && <div className="note-error" role="alert">{outcome.taskError}</div>}
          {outcome?.taskResult && (
            <div className={`results ${outcome.taskResult.passed ? 'results-pass' : 'results-fail'}`}>
              <div className="results-title">
                <span aria-hidden="true">{outcome.taskResult.passed ? '✓ ' : '✗ '}</span>
                {outcome.taskResult.passed ? t('tasks.result.passed') : outcome.unfinished ? t('tasks.result.unfinished') : t('tasks.result.notYet')}
              </div>
              {!outcome.taskResult.passed && outcome.taskResult.score > 0 && <p>{t('tasks.result.score', { percent: Math.round(outcome.taskResult.score * 100) })}</p>}
            </div>
          )}
          {results?.length > 0 && (
            <div className={`results ${allPass ? 'results-pass' : 'results-fail'}`}>
              <div className="results-title">
                {allPass ? t('lab.allPassed') : t('lab.checksPassed', { passed: results.filter((r) => r.pass).length, total: results.length })}
              </div>
              <ul>
                {results.map((r, i) => (
                  <li key={i} className={r.pass ? 'pass' : 'fail'}>
                    <span className="mark" aria-hidden="true">{r.pass ? '✓' : '✗'}</span>
                    <span>
                      <span className="sr-only">{r.pass ? t('lab.passed') : t('lab.notYet')}</span>
                      {r.label}
                      {!r.pass && r.hint && <span className="result-hint">{r.hint}</span>}
                      {!r.pass && r.detail && <span className="result-detail">{r.detail}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {!allPass && outcome.runError && <div className="note-error">{t('lab.codeProblem', { message: outcome.runError })}</div>}
            </div>
          )}
        </div>

        <div className="help">
          {task.hints?.slice(0, hintsShown).map((h, i) => (
            <div key={i} className="hint"><strong>{t('lab.hint', { number: i + 1 })}</strong> <Text text={h} /></div>
          ))}
          <div className="help-actions">
            {task.hints && hintsShown < task.hints.length && (
              <button className="btn" onClick={() => onRevealHint(hintsShown + 1)}>
                💡 {hintsShown === 0 ? t('lab.showHint') : t('lab.showAnotherHint')}
              </button>
            )}
            <button className="btn" onClick={() => setConfirmSolution(true)}>{t('lab.showSolution')}</button>
          </div>
          {solutionError && <div className="note-error" role="alert">{solutionError}</div>}
          {solution != null && (
            <div className="solution">
              <div className="example-label">{t('lab.solution')}</div>
              {activity ? <AnswerView type={task.type} spec={task.spec} answer={solution} /> : <pre><code>{solutionText}</code></pre>}
              <button className="btn" onClick={() => onUseSolution(solution)}>
                {activity ? t('tasks.putInWorkspace') : isCode ? t('lab.putInEditor') : t('lab.putInEditors')}
              </button>
            </div>
          )}
        </div>

        {lessonComplete && isLast && (
          <div className="lesson-done">
            <h3>{t('lab.lessonComplete')}</h3>
            <div className="help-actions">
              {nextLesson && <button className="btn btn-primary" onClick={() => onOpenLesson(nextLesson)}>{t('lab.nextLessonBtn')}</button>}
              {!nextLesson && onBackToCourse && <button className="btn btn-primary" onClick={onBackToCourse}>{t('lab.backToCourse')}</button>}
              <button className="btn" onClick={onOpenLessons}>{t('lab.chooseLesson')}</button>
            </div>
          </div>
        )}
      </div>

      <nav className="task-nav" aria-label={t('lab.taskNav')}>
        <button className="btn" onClick={onPrev} disabled={taskIndex === 0}><ChevronLeft size={16} aria-hidden="true" className="ds-icon-flip" /> {t('common.previous')}</button>
        <button
          className="btn btn-primary"
          onClick={onNext}
          disabled={!passed || isLast}
          title={!passed ? t('lab.nextLocked') : undefined}
        >
          {!passed ? t('lab.lockedNext') : <>{t('common.next')} <ChevronRight size={16} aria-hidden="true" className="ds-icon-flip" /></>}
        </button>
      </nav>

      {confirmSolution && (
        <ConfirmDialog
          title={t('lab.solutionTitle')}
          message={t('lab.solutionMessage')}
          confirmLabel={t('lab.showSolution')}
          cancelLabel={t('lab.keepTrying')}
          onCancel={() => setConfirmSolution(false)}
          onConfirm={async () => {
            setConfirmSolution(false)
            setSolutionError(null)
            try {
              setSolution(await onRevealSolution())
              onSolutionViewed()
            } catch (e) {
              setSolutionError(e.message || t('lab.solutionError'))
            }
          }}
        />
      )}
    </section>
  )
}

/** "Saved" / "Saving…" / "Not saved yet" note under the Check button (only used when a server stores attempts). */
function SaveNote({ state }) {
  const { t } = useTranslation()
  if (!state || state.status === 'idle') return null
  const text = {
    saving: t('lab.saving'),
    saved: t('lab.saved'),
    queued: state.pending > 1 ? t('lab.queuedMany', { count: state.pending }) : t('lab.queued'),
    error: state.message || t('lab.saveError'),
  }[state.status]
  return (
    <div className={`save-note save-${state.status}`} role="status" aria-live="polite">
      {text}
    </div>
  )
}
