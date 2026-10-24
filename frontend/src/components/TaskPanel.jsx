import { useEffect, useRef, useState } from 'react'
import Markup from './Markup.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'

export default function TaskPanel({
  lesson, taskIndex, task, taskProgress, outcome, checking,
  onCheck, onPrev, onNext, onRevealHint, onUseSolution, onSolutionViewed, onRevealSolution, saveState,
  lessonComplete, nextLesson, onOpenLesson, onOpenLessons, onBackToCourse,
}) {
  const [confirmSolution, setConfirmSolution] = useState(false)
  const [solution, setSolution] = useState(null) // text/object once revealed; the server only sends it on request
  const [solutionError, setSolutionError] = useState(null)
  const headingRef = useRef(null)
  const isCode = lesson.runtime === 'python' || lesson.runtime === 'sql'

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
  const solutionText = solution == null ? '' : typeof solution === 'string'
    ? solution
    : Object.entries(solution).filter(([, v]) => v.trim()).map(([k, v]) => `/* ${k.toUpperCase()} */\n${v}`).join('\n')

  return (
    <section className="task-panel" aria-label="Task guide">
      <div className="task-scroll">
        {taskIndex === 0 && lesson.story && <div className="story"><Markup text={lesson.story} /></div>}

        <h2 ref={headingRef} tabIndex={-1} className="task-heading">
          Task {taskIndex + 1}
          {passed && <span className="badge-pass"> ✓ Done</span>}
        </h2>
        <div className="instruction"><Markup text={task.instruction} /></div>

        {task.example && (
          <div className="example">
            <div className="example-label">Example</div>
            <pre><code>{task.example}</code></pre>
          </div>
        )}

        <button className="btn btn-primary btn-big" onClick={onCheck} disabled={checking}>
          {checking ? 'Checking…' : 'Check my work'}
        </button>
        <SaveNote state={saveState} />

        <div aria-live="polite" className="results-region">
          {results && (
            <div className={`results ${allPass ? 'results-pass' : 'results-fail'}`}>
              <div className="results-title">
                {allPass ? '🎉 Great job! Everything passed.' : `${results.filter((r) => r.pass).length} of ${results.length} checks passed`}
              </div>
              <ul>
                {results.map((r, i) => (
                  <li key={i} className={r.pass ? 'pass' : 'fail'}>
                    <span className="mark" aria-hidden="true">{r.pass ? '✓' : '✗'}</span>
                    <span>
                      <span className="sr-only">{r.pass ? 'Passed: ' : 'Not yet: '}</span>
                      {r.label}
                      {!r.pass && r.hint && <span className="result-hint">{r.hint}</span>}
                      {!r.pass && r.detail && <span className="result-detail">{r.detail}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {!allPass && outcome.runError && <div className="note-error">Your code had a problem: {outcome.runError}</div>}
            </div>
          )}
        </div>

        <div className="help">
          {task.hints?.slice(0, hintsShown).map((h, i) => (
            <div key={i} className="hint"><strong>Hint {i + 1}:</strong> <Markup text={h} /></div>
          ))}
          <div className="help-actions">
            {task.hints && hintsShown < task.hints.length && (
              <button className="btn" onClick={() => onRevealHint(hintsShown + 1)}>
                💡 {hintsShown === 0 ? 'Show a hint' : 'Show another hint'}
              </button>
            )}
            <button className="btn" onClick={() => setConfirmSolution(true)}>Show solution</button>
          </div>
          {solutionError && <div className="note-error" role="alert">{solutionError}</div>}
          {solution != null && (
            <div className="solution">
              <div className="example-label">Solution</div>
              <pre><code>{solutionText}</code></pre>
              <button className="btn" onClick={() => onUseSolution(solution)}>
                Put this in my {isCode ? 'editor' : 'editors'}
              </button>
            </div>
          )}
        </div>

        {lessonComplete && isLast && (
          <div className="lesson-done">
            <h3>🏆 Lesson complete!</h3>
            <div className="help-actions">
              {nextLesson && <button className="btn btn-primary" onClick={() => onOpenLesson(nextLesson)}>Next lesson</button>}
              {!nextLesson && onBackToCourse && <button className="btn btn-primary" onClick={onBackToCourse}>Back to course</button>}
              <button className="btn" onClick={onOpenLessons}>Choose a lesson</button>
            </div>
          </div>
        )}
      </div>

      <nav className="task-nav" aria-label="Task navigation">
        <button className="btn" onClick={onPrev} disabled={taskIndex === 0}>← Previous</button>
        <button
          className="btn btn-primary"
          onClick={onNext}
          disabled={!passed || isLast}
          title={!passed ? 'Pass the checks to unlock the next task' : undefined}
        >
          {!passed ? '🔒 Next' : 'Next →'}
        </button>
      </nav>

      {confirmSolution && (
        <ConfirmDialog
          title="Show the solution?"
          message="Try the hints first. The solution will show you the answer for this task."
          confirmLabel="Show solution"
          cancelLabel="Keep trying"
          onCancel={() => setConfirmSolution(false)}
          onConfirm={async () => {
            setConfirmSolution(false)
            setSolutionError(null)
            try {
              setSolution(await onRevealSolution())
              onSolutionViewed()
            } catch (e) {
              setSolutionError(e.message || 'The solution could not be loaded.')
            }
          }}
        />
      )}
    </section>
  )
}

/** "Saved" / "Saving…" / "Not saved yet" note under the Check button (only used when a server stores attempts). */
function SaveNote({ state }) {
  if (!state || state.status === 'idle') return null
  const text = {
    saving: 'Saving…',
    saved: '✓ Saved',
    queued: `Not saved yet - we will keep trying${state.pending > 1 ? ` (${state.pending} waiting)` : ''}`,
    error: state.message || 'This could not be saved.',
  }[state.status]
  return (
    <div className={`save-note save-${state.status}`} role="status" aria-live="polite">
      {text}
    </div>
  )
}
