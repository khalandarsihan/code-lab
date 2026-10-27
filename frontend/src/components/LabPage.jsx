import { useTranslation } from 'react-i18next'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLesson } from '../hooks/useLesson.js'
import { useProgress } from '../hooks/useProgress.js'
import { useRunner } from '../hooks/useRunner.js'
import { useRewards } from '../rewards/RewardsContext.jsx'
import { play } from '../prefs/sound.js'
import { getDraft, saveDraft, clearDraft, recordCheck, revealSolution, flushPending } from '../adapters/progressAdapter.js'
import { useNavigate, useParams } from 'react-router-dom'
import { useSaveState } from '../hooks/useSaveState.js'
import LabTopBar from './LabTopBar.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import TaskPanel from './TaskPanel.jsx'
import Workspace from './Workspace.jsx'
import LessonPicker from './LessonPicker.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import { checkTaskAnswer } from '../adapters/taskAdapter.js'
import { emptyAnswer, solutionForPage } from '../tasks/checkers/index.js'
import TaskWorkspace, { TaskToolbar } from '../tasks/TaskWorkspace.jsx'

const LAST_KEY = 'codelab.lastLesson'

// SQL keeps one editor text per task (a query is rewritten for each task); the
// other tracks keep one program or page that grows across tasks.
const perTaskCode = (lesson) => lesson?.runtime === 'sql'
// A task with a `type` other than "code" is an activity (quiz, match, sort, ...) with its own workspace and checker.
const isActivity = (task) => Boolean(task?.type) && task.type !== 'code'
const starterCode = (lesson) =>
  perTaskCode(lesson) ? {} : typeof lesson.starter === 'string' ? lesson.starter : { html: '', css: '', js: '', ...lesson.starter }

export default function LabPage() {
  return <Lab />
}

function Lab() {
  const { t } = useTranslation()
  const { slug, lessonId } = useParams() // /course/:slug/lesson/:lessonId
  const navigate = useNavigate()
  const { course, catalog, lesson, error, nextLesson, prevLesson } = useLesson(slug, lessonId)
  const [taskIndex, setTaskIndex] = useState(0)
  const [code, setCode] = useState(null)
  const [outcomes, setOutcomes] = useState({})
  const [answers, setAnswers] = useState({}) // activities: task id -> the answer so far
  const [feedback, setFeedback] = useState({}) // activities: task id -> details of the last check
  const [saves, setSaves] = useState({}) // activities: task id -> how many Checks have been stored (a class leaderboard waits for the save)
  const [resets, setResets] = useState(0) // "Start again" remounts the activity (a workspace may hold typing of its own)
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

  const openLesson = useCallback(
    (id, options) => {
      navigate(`/course/${slug}/lesson/${encodeURIComponent(id)}`, options)
      setPickerOpen(false)
    },
    [navigate, slug],
  )

  // A lesson opened under the wrong course in the address goes to the course it belongs to.
  useEffect(() => {
    if (lesson?.course && lesson.course !== slug) {
      navigate(`/course/${lesson.course}/lesson/${encodeURIComponent(lesson.id)}`, { replace: true })
    }
  }, [lesson, slug, navigate])
  useEffect(() => {
    if (lesson) try { localStorage.setItem(LAST_KEY, lesson.id) } catch { /* ignore */ }
  }, [lesson])

  // New lesson: load the saved draft (or the starter code) and reset per-lesson UI.
  useEffect(() => {
    if (!lesson) return
    let alive = true
    setCode(null)
    setOutcomes({})
    setAnswers({})
    setFeedback({})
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

  const { afterCheck } = useRewards()
  const activity = isActivity(task)
  const answer = activity ? answers[task.id] ?? emptyAnswer(task.type, task.spec) : null
  const setAnswer = useCallback((value) => task && setAnswers((a) => ({ ...a, [task.id]: value })), [task])

  // Activities: the answer is checked by the shared checker (in the browser in local mode, on the server otherwise).
  // `override` lets a workspace check an answer it has only just produced (the story checks every choice).
  const checkActivity = useCallback(
    async (override, pressed = false) => {
      const given = override ?? answer
      setChecking(true)
      try {
        const res = await checkTaskAnswer({ lesson, task, answer: given })
        setFeedback((f) => ({ ...f, [task.id]: res.details }))
        if (res.details?.complete === false) {
          // A story that is not finished has nothing to report, unless the student pressed Check: then say to keep going.
          if (pressed) setOutcomes((o) => ({ ...o, [task.id]: { results: [], taskResult: res, unfinished: true } }))
          return
        }
        setOutcomes((o) => ({ ...o, [task.id]: { results: [], taskResult: res } }))
        if (res.passed) markPassed(task.id)
        recordCheck({
          lessonId: lesson.id,
          task,
          code: given,
          results: [{ pass: res.passed }],
          hintsUsed: progress?.tasks[task.id]?.hintsUsed ?? 0,
          timeSpentSec: takeTaskSeconds(task.id),
          challengeStars: res.details?.challenge?.stars,
        }).then(
          (saved) => {
            setSaves((n) => ({ ...n, [task.id]: (n[task.id] ?? 0) + 1 }))
            if (res.passed && saved.state !== 'queued') afterCheck()
          },
          () => {},
        )
        if (!res.passed) play('tryAgain')
      } catch (e) {
        setOutcomes((o) => ({ ...o, [task.id]: { results: [], taskError: e?.message || t('tasks.result.checkFailed') } }))
      } finally {
        setChecking(false)
      }
    },
    [answer, lesson, task, markPassed, progress, takeTaskSeconds, afterCheck, t],
  )

  const onCheck = useCallback(async () => {
    if (activity) return checkActivity(undefined, true)
    if (!task || activeCode == null) return
    setChecking(true)
    try {
      const outcome = await runner.check(activeCode, task.tests, { lesson, taskIndex })
      setOutcomes((o) => ({ ...o, [task.id]: outcome }))
      const allPassed = outcome.results.length > 0 && outcome.results.every((r) => r.pass)
      if (allPassed) markPassed(task.id)
      else play('tryAgain')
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
          if (allPassed && saved.state !== 'queued') afterCheck()
        },
        () => {}, // the queue shows the problem in the save note
      )
    } finally {
      setChecking(false)
    }
  }, [activity, checkActivity, task, activeCode, lesson, taskIndex, runner, markPassed, progress, takeTaskSeconds, afterCheck])

  const doReset = () => {
    setConfirmReset(false)
    clearDraft(lesson.id)
    setCode(starterCode(lesson))
  }

  if (error) return <div className="page-message" role="alert">{error}</div>
  if (!lesson || !task || code == null || !progress) {
    return (
      <div className="lab-main" role="status" aria-busy="true" aria-label={t('lab.loading')}>
        <div className="task-panel"><div className="task-scroll"><Skeleton width="40%" height={24} /><br /><Skeleton height={14} /><br /><Skeleton height={14} width="80%" /><br /><Skeleton height={90} radius="12px" /></div></div>
        <div className="workspace-panel"><div className="task-scroll"><Skeleton height={36} radius="10px" /><br /><Skeleton height={260} radius="14px" /></div></div>
      </div>
    )
  }

  const passedCount = lesson.tasks.filter((t) => progress.tasks[t.id]?.status === 'passed').length

  return (
    <div className="lab">
      <a className="skip-link" href="#workspace">{t('lab.skip')}</a>
      <LabTopBar
        course={course}
        lesson={lesson}
        taskIndex={taskIndex}
        passedCount={passedCount}
        getSeconds={getSeconds}
        onOpenLessons={() => setPickerOpen(true)}
        prevLesson={prevLesson(lesson.id)}
        nextLesson={nextLesson(lesson.id)}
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
          onUseSolution={(solution) => (activity ? setAnswer(solutionForPage(task.type, task.spec, solution)) : setActiveCode(typeof solution === 'string' ? solution : { html: '', css: '', js: '', ...solution }))}
          lessonComplete={progress.status === 'completed'}
          nextLesson={nextLesson(lesson.id)?.id ?? null}
          onBackToCourse={() => navigate(`/course/${slug}`)}
          onOpenLesson={openLesson}
          onOpenLessons={() => setPickerOpen(true)}
        />
        <div id="workspace" tabIndex={-1} className={`workspace-panel${fullscreen ? ' fullscreen' : ''}`}>
          {activity ? (
            <TaskWorkspace
              key={`${task.id}-${resets}`}
              type={task.type}
              spec={task.spec}
              answer={answer}
              onChange={setAnswer}
              feedback={feedback[task.id]}
              onCheck={checkActivity}
              checking={checking}
              lessonId={lesson.id}
              taskId={task.id}
              saved={saves[task.id] ?? 0}
              toolbar={
                <TaskToolbar
                  fullscreen={fullscreen}
                  onToggleFullscreen={() => setFullscreen((f) => !f)}
                  onReset={() => {
                    setAnswer(emptyAnswer(task.type, task.spec))
                    setResets((n) => n + 1)
                    setFeedback((f) => ({ ...f, [task.id]: undefined }))
                    setOutcomes((o) => ({ ...o, [task.id]: undefined }))
                  }}
                />
              }
            />
          ) : (
            <Workspace
              runtime={lesson.runtime}
              code={activeCode}
              onCodeChange={setActiveCode}
              lesson={lesson}
              taskIndex={taskIndex}
              runner={runner}
              fullscreen={fullscreen}
              onToggleFullscreen={() => setFullscreen((f) => !f)}
              onReset={() => setConfirmReset(true)}
            />
          )}
        </div>
      </main>
      {pickerOpen && (
        <LessonPicker catalog={catalog} currentId={lesson.id} onPick={openLesson} onClose={() => setPickerOpen(false)} />
      )}
      {confirmReset && (
        <ConfirmDialog
          title={t('lab.resetTitle')}
          message={t('lab.resetMessage')}
          confirmLabel={t('lab.resetConfirm')}
          cancelLabel={t('lab.resetCancel')}
          onConfirm={doReset}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </div>
  )
}
