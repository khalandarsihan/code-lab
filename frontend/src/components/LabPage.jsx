import { useCallback, useEffect, useRef, useState } from 'react'
import { useLesson } from '../hooks/useLesson.js'
import { useProgress } from '../hooks/useProgress.js'
import { useRunner } from '../hooks/useRunner.js'
import { getDraft, saveDraft, clearDraft, recordCheck, revealSolution, flushPending } from '../adapters/progressAdapter.js'
import { logout } from '../adapters/sessionAdapter.js'
import { useSession } from '../hooks/useSession.js'
import { useSaveState } from '../hooks/useSaveState.js'
import LabTopBar from './LabTopBar.jsx'
import TaskPanel from './TaskPanel.jsx'
import Workspace from './Workspace.jsx'
import LessonPicker from './LessonPicker.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'

const LAST_KEY = 'codelab.lastLesson'
const readHash = () => decodeURIComponent(location.hash.replace(/^#\/lesson\//, '')) || null
const safeGet = (k) => { try { return localStorage.getItem(k) } catch { return null } }

// SQL keeps one editor text per task (a query is rewritten for each task); the
// other tracks keep one program or page that grows across tasks.
const perTaskCode = (lesson) => lesson?.runtime === 'sql'
const starterCode = (lesson) =>
  perTaskCode(lesson) ? {} : typeof lesson.starter === 'string' ? lesson.starter : { html: '', css: '', js: '', ...lesson.starter }

export default function LabPage() {
  const { ready, session, error: sessionError } = useSession()
  if (sessionError) return <div className="page-message" role="alert">{sessionError}</div>
  if (!ready) return <div className="page-message">Loading…</div>
  return <Lab session={session} />
}

function Lab({ session }) {
  const [lessonId, setLessonId] = useState(readHash)
  const { catalog, lesson, error, firstLessonId, nextLessonId } = useLesson(lessonId)
  const [taskIndex, setTaskIndex] = useState(0)
  const [code, setCode] = useState(null)
  const [outcomes, setOutcomes] = useState({})
  const [checking, setChecking] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const positioned = useRef(null)

  const task = lesson?.tasks[taskIndex]
  const { progress, markPassed, revealHint, markSolutionViewed, getSeconds, takeTaskSeconds } = useProgress(lesson, task?.id)
  const saveState = useSaveState()
  const runner = useRunner(lesson?.runtime ?? 'python', lesson?.id, lesson)
  const perTask = perTaskCode(lesson)
  const activeCode = code == null || !task ? null : perTask ? code[task.id] ?? task.starter ?? lesson.starter : code
  const setActiveCode = useCallback(
    (v) => (perTask && task ? setCode((c) => ({ ...c, [task.id]: v })) : setCode(v)),
    [perTask, task],
  )

  const openLesson = useCallback((id) => {
    location.hash = `#/lesson/${encodeURIComponent(id)}`
    setPickerOpen(false)
  }, [])

  // Which lesson: URL hash, else the last one used, else the first.
  useEffect(() => {
    const onHash = () => setLessonId(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    if (!lessonId && firstLessonId) {
      const last = safeGet(LAST_KEY)
      openLesson(catalog.some((l) => l.id === last) ? last : firstLessonId)
    }
  }, [lessonId, firstLessonId, catalog, openLesson])
  useEffect(() => {
    if (lesson) try { localStorage.setItem(LAST_KEY, lesson.id) } catch { /* ignore */ }
  }, [lesson])

  // New lesson: load the saved draft (or the starter code) and reset per-lesson UI.
  useEffect(() => {
    if (!lesson) return
    let alive = true
    setCode(null)
    setOutcomes({})
    setTaskIndex(0)
    setFullscreen(false)
    positioned.current = null
    getDraft(lesson.id).then((d) => alive && setCode(d ?? starterCode(lesson)))
    return () => { alive = false }
  }, [lesson])

  // Once progress is loaded, open at the first task that isn't done yet.
  useEffect(() => {
    if (!lesson || !progress || positioned.current === lesson.id) return
    positioned.current = lesson.id
    const i = lesson.tasks.findIndex((t) => progress.tasks[t.id]?.status !== 'passed')
    setTaskIndex(i === -1 ? lesson.tasks.length - 1 : i)
  }, [lesson, progress])

  // Keep the student's code (debounced).
  useEffect(() => {
    if (!lesson || code == null) return
    const id = setTimeout(() => saveDraft(lesson.id, code), 400)
    return () => clearTimeout(id)
  }, [lesson, code])

  useEffect(() => {
    if (!fullscreen) return
    const onKey = (e) => e.key === 'Escape' && !e.target.closest?.('.cm-editor') && setFullscreen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen])

  const onCheck = useCallback(async () => {
    if (!task || activeCode == null) return
    setChecking(true)
    try {
      const outcome = await runner.check(activeCode, task.tests, { lesson, taskIndex })
      setOutcomes((o) => ({ ...o, [task.id]: outcome }))
      if (outcome.results.length > 0 && outcome.results.every((r) => r.pass)) markPassed(task.id)
      // Every Check is stored (on the server in Frappe mode; a no-op in local mode). Not awaited:
      // the student sees the results at once and the "Saved" note follows.
      recordCheck({
        lessonId: lesson.id,
        task,
        code: activeCode,
        results: outcome.results,
        hintsUsed: progress?.tasks[task.id]?.hintsUsed ?? 0,
        timeSpentSec: takeTaskSeconds(task.id),
      }).then(
        (saved) => {
          // SQL: a task that changes data hands back the statement later tasks are checked against.
          if (saved.result?.replay) task.replay = saved.result.replay
        },
        () => {}, // the queue shows the problem in the save note
      )
    } finally {
      setChecking(false)
    }
  }, [task, activeCode, lesson, taskIndex, runner, markPassed, progress, takeTaskSeconds])

  const doReset = () => {
    setConfirmReset(false)
    clearDraft(lesson.id)
    setCode(starterCode(lesson))
  }

  if (error) return <div className="page-message" role="alert">{error}</div>
  if (!lesson || !task || code == null || !progress) return <div className="page-message">Loading lesson…</div>

  const passedCount = lesson.tasks.filter((t) => progress.tasks[t.id]?.status === 'passed').length

  return (
    <div className="lab">
      <a className="skip-link" href="#workspace">Skip to the workspace</a>
      <LabTopBar
        lesson={lesson}
        taskIndex={taskIndex}
        passedCount={passedCount}
        getSeconds={getSeconds}
        onOpenLessons={() => setPickerOpen(true)}
        session={session}
        onLogout={logout}
      />
      <main className={`lab-main${fullscreen ? ' is-fullscreen' : ''}`}>
        <TaskPanel
          key={lesson.id}
          lesson={lesson}
          taskIndex={taskIndex}
          task={task}
          taskProgress={progress.tasks[task.id]}
          outcome={outcomes[task.id]}
          checking={checking}
          onCheck={onCheck}
          onPrev={() => setTaskIndex((i) => Math.max(0, i - 1))}
          onNext={() => setTaskIndex((i) => Math.min(lesson.tasks.length - 1, i + 1))}
          onRevealHint={(n) => revealHint(task.id, n)}
          onRevealSolution={() => revealSolution(lesson.id, task)}
          onSolutionViewed={() => markSolutionViewed(task.id)}
          saveState={saveState}
          onUseSolution={(solution) => setActiveCode(typeof solution === 'string' ? solution : { html: '', css: '', js: '', ...solution })}
          lessonComplete={progress.status === 'completed'}
          nextLesson={nextLessonId(lesson.id)}
          onOpenLesson={openLesson}
          onOpenLessons={() => setPickerOpen(true)}
        />
        <div id="workspace" tabIndex={-1} className={`workspace-panel${fullscreen ? ' fullscreen' : ''}`}>
          <Workspace
            runtime={lesson.runtime}
            code={activeCode}
            onCodeChange={setActiveCode}
            lesson={lesson}
            runner={runner}
            fullscreen={fullscreen}
            onToggleFullscreen={() => setFullscreen((f) => !f)}
            onReset={() => setConfirmReset(true)}
          />
        </div>
      </main>
      {pickerOpen && (
        <LessonPicker catalog={catalog} currentId={lesson.id} onPick={openLesson} onClose={() => setPickerOpen(false)} />
      )}
      {confirmReset && (
        <ConfirmDialog
          title="Start this lesson's code again?"
          message="Your code will go back to how this lesson started. Your finished tasks stay finished."
          confirmLabel="Reset my code"
          cancelLabel="Keep my code"
          onConfirm={doReset}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </div>
  )
}
