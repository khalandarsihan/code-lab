import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildToolbox } from '../../blocks/catalog.js'
import CodeEditor from '../../components/CodeEditor.jsx'
import { convertAnswer, emptyAnswer } from '../checkers/robot_grid.js'
import { compileAnswer, countStatements, emptyBlocks, normalizeWorld, printProgram, runProgram } from '../checkers/robot/index.js'
import { getTaskStat } from '../../adapters/taskAdapter.js'
import ChallengePanel, { ClassStatPanel } from '../ChallengePanel.jsx'
import { Live, Prompt, useAnnouncer } from '../common.jsx'
import { frameAngles, frameText, outcomeText } from '../robot/describe.js'
import RobotWorld from '../robot/RobotWorld.jsx'
import '../robot/robot.css'

const BlocklyEditor = lazy(() => import('../../components/BlocklyEditor.jsx'))

// Milliseconds per step for the speed slider: 1 = slow ... 5 = fast.
const DELAYS = [1100, 700, 420, 220, 70]
const useReducedMotion = () => {
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(query.matches)
    query.addEventListener?.('change', on)
    return () => query.removeEventListener?.('change', on)
  }, [])
  return reduced
}

/** What the program is, without the practice metrics that ride along in the answer. */
const programKey = (answer) => (answer?.mode === 'text' ? `t:${answer.text ?? ''}` : `b:${JSON.stringify(answer?.blocks ?? null)}`)

/** Translates a text made by describe.js (its direction values are keys of their own). */
function say(t, { key, values, dirs = [], fallback }) {
  const v = { ...values }
  for (const d of dirs) v[d] = t(`robot.${v[d]}`)
  return t(key, { ...v, defaultValue: fallback ?? key })
}

/** A parse or block error: the common ones are translated, the rest stay in English (they name the line). */
const TRANSLATED_ERRORS = ['unknown_word', 'unexpected_indent', 'expected_indent', 'indent', 'not_available', 'missing_value', 'no_start', 'unknown_block', 'unknown_function', 'type_mismatch']
export function errorText(t, error) {
  if (!TRANSLATED_ERRORS.includes(error.code)) return error.message
  const line = error.line ?? Number(String(error.id ?? '').slice(1))
  const key = error.code === 'unknown_word' && error.suggestion ? 'unknown_word_suggest' : error.code
  return t(`robot.error.${key}`, { line, word: error.word ?? '', suggestion: error.suggestion ?? '', defaultValue: error.message })
}
const isTranslated = (error) => TRANSLATED_ERRORS.includes(error.code)

/**
 * robot_grid: write a program (blocks or Python-like text), watch the robot run it, then press Check.
 * The robot runs HERE for practice, on the world shown (the shared engine); Check is judged by the shared checker
 * (in the browser for the demo, on the server otherwise) which also tries the hidden worlds.
 */
export default function RobotGridWorkspace({ spec, answer, onChange, feedback, lessonId, taskId, saved = 0 }) {
  const { t } = useTranslation()
  const reducedMotion = useReducedMotion()
  const announcer = useAnnouncer()
  const mode = answer?.mode === 'text' ? 'text' : 'blocks'
  const modes = spec.mode === 'both' ? ['blocks', 'text'] : [spec.mode === 'text' ? 'text' : 'blocks']
  const world = useMemo(() => {
    try {
      return normalizeWorld(spec.world)
    } catch {
      return null
    }
  }, [spec.world])
  const toolbox = useMemo(() => buildToolbox(spec.allowedBlocks, Object.fromEntries(['move', 'sensing', 'loops', 'decisions', 'functions', 'variables'].map((k) => [k, t(`blocks.category.${k}`)]))), [spec.allowedBlocks, t])
  const starter = useMemo(() => emptyAnswer(spec), [spec])
  const [run, setRun] = useState(null) // { frames, outcome, metrics, angles }
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(3)
  const [problems, setProblems] = useState([])
  const [switchNote, setSwitchNote] = useState('')
  const lastProgram = useRef(programKey(answer))

  const compiled = useMemo(() => compileAnswer(answer), [answer])

  // A task with a class leaderboard: once the answer has passed (and been saved), how does the student's best compare with the class?
  const passedNow = feedback?.stage === 'ran' && feedback.rules?.every((r) => r.ok) && !feedback.notAllowed?.length && (!spec.challenge || feedback.challenge?.stars >= 1)
  const stepsNow = feedback?.metrics?.steps
  const [stat, setStat] = useState(null)
  useEffect(() => {
    if (!spec.leaderboard || !lessonId || !taskId || !passedNow) return undefined
    let alive = true
    getTaskStat({ lesson: { id: lessonId }, task: { id: taskId }, steps: stepsNow }).then((s) => alive && setStat(s), () => {})
    return () => { alive = false }
  }, [spec.leaderboard, lessonId, taskId, passedNow, stepsNow, saved])
  const blocksNow = compiled.errors.length ? null : countStatements(compiled.program)
  const idle = useMemo(() => (world ? runProgram({ functions: {}, main: [] }, world).frames[0] : null), [world])

  // Any edit of the program puts the robot back at the start. (The metrics kept in the answer are not an edit.)
  useEffect(() => {
    const key = programKey(answer)
    if (lastProgram.current === key) return
    lastProgram.current = key
    setRun(null)
    setIndex(0)
    setPlaying(false)
    setProblems([])
  }, [answer])

  const build = useCallback(() => {
    const out = compileAnswer(answer)
    if (out.errors.length) {
      setProblems(out.errors)
      setRun(null) // the list of problems below is a role="alert", so it is read out by itself
      return null
    }
    setProblems([])
    const result = runProgram(out.program, world)
    const built = { ...result, angles: frameAngles(result.frames) }
    setRun(built)
    return built
  }, [answer, world, t, announcer])

  const doRun = () => {
    const built = build()
    if (!built) return
    setIndex(0)
    setPlaying(built.frames.length > 1)
    if (built.frames.length <= 1) announcer.say(say(t, outcomeText(built.outcome, built.metrics, world)))
  }
  const doStep = () => {
    let current = run
    if (!current) {
      current = build()
      if (!current) return
      setIndex(0)
    }
    setPlaying(false)
    setIndex((i) => {
      const next = Math.min(i + 1, current.frames.length - 1)
      return next
    })
  }
  const doPause = () => setPlaying(false)
  const doReset = () => {
    setPlaying(false)
    setRun(null)
    setIndex(0)
    setProblems([])
    announcer.say(t('robot.controls.wasReset'))
  }

  const last = run ? run.frames.length - 1 : 0
  const frame = run ? run.frames[Math.min(index, last)] : idle
  const angle = run ? run.angles[Math.min(index, last)] : 0
  const finished = Boolean(run) && index >= last
  const delay = DELAYS[speed - 1]

  useEffect(() => {
    if (!playing || !run) return undefined
    if (index >= last) {
      setPlaying(false)
      return undefined
    }
    const id = setTimeout(() => setIndex((i) => i + 1), delay)
    return () => clearTimeout(id)
  }, [playing, run, index, last, delay])

  // The outcome of the last practice run goes into the answer too (for the teacher's eyes; the marker works it out again and ignores it).
  useEffect(() => {
    if (!run || !finished) return
    const metrics = { end: run.outcome.end, steps: run.metrics.steps, blocks: run.metrics.blocks, loops: run.metrics.loops, atGoal: run.outcome.atGoal }
    if (JSON.stringify(answer?.metrics) !== JSON.stringify(metrics)) onChange({ ...answer, metrics })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, run])

  // Screen readers: one sentence per step (slow speeds and the Step button); at fast speeds only the ending.
  useEffect(() => {
    if (!run) return
    if (index >= last) announcer.say(say(t, outcomeText(run.outcome, run.metrics, world)))
    else if (index > 0 && (!playing || speed <= 3)) announcer.say(say(t, frameText(run.frames[index])))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, run])

  const stmt = run && !finished ? frame.stmt : run && finished ? run.outcome.stmt ?? frame.stmt : null
  const runLine = mode === 'text' && stmt && String(stmt).startsWith('L') ? Number(String(stmt).slice(1)) : null
  const errorLines = mode === 'text' ? problems.map((p) => p.line).filter(Boolean) : []
  const crash = frame?.event === 'crash' ? frame.crash : null
  const trail = useMemo(() => (run ? run.frames.slice(0, Math.min(index, last) + 1).map((f) => [f.x, f.y]) : []), [run, index, last])
  const outcome = finished ? outcomeText(run.outcome, run.metrics, world) : null

  const switchTo = (next) => {
    if (next === mode) return
    const converted = convertAnswer(answer, next)
    if (!converted) {
      setSwitchNote(t(next === 'blocks' ? 'robot.switch.cannotBlocks' : 'robot.switch.cannotText'))
      return
    }
    setSwitchNote('')
    onChange(converted)
  }

  if (!world) return <div className="task-body"><p className="task-error" role="alert">{t('robot.brokenWorld')}</p></div>

  const rules = spec.rules ?? {}
  const verdict = (name) => feedback?.rules?.find((r) => r.rule === name)?.ok
  const mark = (ok) => (ok === undefined ? '☐' : ok ? '✓' : '✗')
  const goalRows = [
    rules.reachGoal && ['reachGoal', t('robot.rule.reachGoal')],
    rules.collectAll && ['collectAll', t('robot.rule.collectAll')],
    rules.deliverAll && ['deliverAll', t('robot.rule.deliverAll')],
    rules.avoidWalls && ['avoidWalls', t('robot.rule.avoidWalls')],
    rules.maxSteps !== undefined && ['maxSteps', t('robot.rule.maxSteps', { count: rules.maxSteps })],
    rules.maxBlocks !== undefined && ['maxBlocks', t('robot.rule.maxBlocks', { count: rules.maxBlocks })],
    rules.mustUseLoop && ['mustUseLoop', t('robot.rule.mustUseLoop')],
    rules.mustUseConditional && ['mustUseConditional', t('robot.rule.mustUseConditional')],
    rules.mustUseFunction && ['mustUseFunction', t('robot.rule.mustUseFunction')],
  ].filter(Boolean)

  const goalsBox = (
      <div className="robot-goals-box">
        <h3>{t('robot.goals.title')}</h3>
        <ul className="robot-goals">
          {goalRows.map(([name, text]) => (
            <li key={name}><span className="mark" aria-hidden="true">{mark(verdict(name))}</span><span className="sr-only">{verdict(name) === undefined ? t('robot.goals.todo') : verdict(name) ? t('tasks.common.correct') : t('tasks.common.notYet')}</span>{text}</li>
          ))}
        </ul>
        {spec.hiddenCount > 0 && <p className="robot-hidden-note">{t('robot.goals.hidden', { count: spec.hiddenCount })}</p>}
        {spec.allowedBlocks?.length > 0 && mode === 'text' && <p className="robot-hidden-note">{t('robot.goals.allowedText')}</p>}
        {feedback?.stage === 'ran' && (
          <>
            {feedback.notAllowed?.length > 0 && <p className="task-error" role="alert">{t('robot.feedback.notAllowed', { names: feedback.notAllowed.map((n) => t(`robot.blockName.${n}`, { defaultValue: n })).join(', ') })}</p>}
            <ul className="robot-worlds">
              {feedback.worlds.map((w, i) => (
                <li key={i}>
                  <span className="mark" aria-hidden="true">{w.passed ? '✓' : '✗'}</span>
                  <span>{w.hidden ? t('robot.feedback.hiddenWorld', { number: i }) : t('robot.feedback.yourWorld')}: {w.passed ? t('robot.feedback.worldPassed') : t(`robot.feedback.end.${w.end}`, { defaultValue: t('robot.feedback.worldFailed') })}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {feedback?.stage === 'invalid' && (
          <ul className="robot-errors" role="alert">{feedback.errors.map((e, i) => <li key={i}>{errorText(t, e)}</li>)}</ul>
        )}
      </div>
  )

  return (
    <div className="task-body robot-ws">
      <Prompt text={spec.prompt} />
      <div className="robot-worldbox">
        <RobotWorld world={world} frame={frame} angle={angle} moveMs={Math.min(delay * 0.85, 400)} reducedMotion={reducedMotion} crash={crash} trail={trail} />
      </div>
      <div className="robot-side">
        <div className="robot-controls" role="group" aria-label={t('robot.controls.label')}>
          <button type="button" className="btn btn-primary" onClick={doRun}>{playing ? t('robot.controls.restart') : t('robot.controls.run')}</button>
          <button type="button" className="btn" onClick={doStep} disabled={finished}>{t('robot.controls.step')}</button>
          <button type="button" className="btn" onClick={doPause} disabled={!playing}>{t('robot.controls.pause')}</button>
          <button type="button" className="btn" onClick={doReset} disabled={!run && problems.length === 0}>{t('robot.controls.reset')}</button>
          <label className="robot-speed">
            {t('robot.controls.speed')}
            <input type="range" min="1" max="5" step="1" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-valuetext={t(`robot.controls.speedName.${speed}`)} />
            <span aria-hidden="true">{t(`robot.controls.speedName.${speed}`)}</span>
          </label>
        </div>
        <div className="robot-counters" aria-label={t('robot.counters.label')}>
          <span>{t('robot.counters.steps', { used: run ? frame.step : 0, limit: world.stepLimit })}</span>
          <span>{blocksNow === null ? t('robot.counters.blocksUnknown') : rules.maxBlocks !== undefined ? t('robot.counters.blocksMax', { used: blocksNow, max: rules.maxBlocks }) : t('robot.counters.blocks', { used: blocksNow })}</span>
          {world.items.some((i) => i.kind === 'item') && <span>{t('robot.counters.items', { held: frame.held.length })}</span>}
        </div>
        {outcome && <p className={`robot-message is-${outcome.tone}`}>{say(t, outcome)}</p>}
        {problems.length > 0 && (
          <ul className="robot-errors" role="alert">
            {problems.slice(0, 4).map((p, i) => <li key={i} lang={isTranslated(p) ? undefined : 'en'}>{errorText(t, p)}</li>)}
          </ul>
        )}
        <Live message={announcer.message} visible={false} />
        {goalsBox}
        <ChallengePanel spec={spec} type="robot_grid" feedback={feedback} />
        <ClassStatPanel spec={spec} type="robot_grid" lessonId={lessonId} taskId={taskId} value={feedback?.metrics?.[spec.challenge?.metric]} passed={Boolean(feedback?.challenge?.stars >= 1 && feedback?.rules?.every((r) => r.ok))} saved={saved} />
      </div>

      {spec.leaderboard && passedNow && stat?.available && (
        <section className="robot-stat" aria-label={t('robot.stat.title')}>
          <h3>{t('robot.stat.title')}</h3>
          {stat.demo && <p className="robot-hidden-note">{t('robot.stat.demo')}</p>}
          {stat.mine && <p>{t('robot.stat.yours', { steps: stat.mine })}</p>}
          {stat.shown ? (
            <>
              <p>{t('robot.stat.rank', { rank: stat.rank, count: stat.outOf })}</p>
              <p>{t('robot.stat.best', { steps: stat.best })}</p>
              <p>{t('robot.stat.percentile', { percent: stat.percentile })}</p>
            </>
          ) : (
            <p>{stat.inClass ? t('robot.stat.keepGoing') : t('robot.stat.noClass')}</p>
          )}
        </section>
      )}

      <div className="robot-editor">
        {modes.length > 1 && (
          <div className="robot-tabs" role="group" aria-label={t('robot.switch.label')}>
            {modes.map((m) => (
              <button key={m} type="button" className="btn btn-small" aria-pressed={mode === m} onClick={() => switchTo(m)}>{t(`robot.switch.${m}`)}</button>
            ))}
          </div>
        )}
        {switchNote && <p className="task-note" role="status">{switchNote}</p>}
        {mode === 'blocks' ? (
          <Suspense fallback={<p className="muted">{t('robot.loadingBlocks')}</p>}>
            <BlocklyEditor
              toolbox={toolbox}
              value={answer?.blocks ?? null}
              starter={starter.mode === 'blocks' ? starter.blocks : emptyBlocks()}
              onChange={(blocks) => onChange({ mode: 'blocks', blocks })}
              renderText={(state) => printProgram(compileAnswer({ mode: 'blocks', blocks: state }).program)}
              highlightId={stmt && !String(stmt).startsWith('L') ? stmt : null}
            />
          </Suspense>
        ) : (
          <CodeEditor
            language="python"
            value={answer?.text ?? ''}
            onChange={(text) => onChange({ mode: 'text', text })}
            label={t('robot.textEditor')}
            runLine={runLine}
            errorLines={errorLines}
            height="16rem"
          />
        )}
      </div>

    </div>
  )
}
