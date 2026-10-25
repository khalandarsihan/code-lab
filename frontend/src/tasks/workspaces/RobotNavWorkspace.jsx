import { Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildNavToolbox } from '../../blocks/navCatalog.js'
import CodeEditor from '../../components/CodeEditor.jsx'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { compileAnswer, countStatements, emptyBlocks, normalizeNavWorld, printProgram, runProgram } from '../checkers/nav/index.js'
import { convertAnswer, emptyAnswer } from '../checkers/robot_nav.js'
import ChallengePanel, { ClassStatPanel } from '../ChallengePanel.jsx'
import { Live, Prompt, useAnnouncer } from '../common.jsx'
import { frameText, graphChoices, outcomeText, runEvents, sayOutcome } from '../nav/describe.js'
import NavArena from '../nav/NavArena.jsx'
import NavGraph from '../nav/NavGraph.jsx'
import SensorStrip from '../nav/SensorStrip.jsx'
import { SPEEDS, useNavPlayback } from '../nav/useNavPlayback.js'
import '../nav/nav.css'

const BlocklyEditor = lazy(() => import('../../components/BlocklyEditor.jsx'))

/** What the program is, without the practice metrics that ride along in the answer. */
const programKey = (answer) => (answer?.mode === 'text' ? `t:${answer.text ?? ''}` : `b:${JSON.stringify(answer?.blocks ?? null)}`)

/** Parse and block errors: the common ones are translated, the rest stay in English (they name the line). */
const TRANSLATED_ERRORS = ['unknown_word', 'unexpected_indent', 'expected_indent', 'indent', 'not_available', 'missing_value', 'no_start', 'unknown_block', 'unknown_function', 'type_mismatch']
export function errorText(t, error) {
  if (!TRANSLATED_ERRORS.includes(error.code)) return error.message
  const line = error.line ?? Number(String(error.id ?? '').slice(1))
  const key = error.code === 'unknown_word' && error.suggestion ? 'unknown_word_suggest' : error.code
  return t(`robot.error.${key}`, { line, word: error.word ?? '', suggestion: error.suggestion ?? '', defaultValue: error.message })
}
const isTranslated = (error) => TRANSLATED_ERRORS.includes(error.code)

/** The goal rules as sentences, in the order a student reads them. */
function goalRows(t, rules, spec) {
  const row = (rule, key, values) => [rule, t(key, values)]
  const out = []
  if (spec.beat !== undefined) out.push(row('beat', 'nav.rule.beat', { beat: spec.beat, count: spec.opponentCount }))
  if (rules.reachGoal) out.push(row('reachGoal', 'nav.rule.reachGoal'))
  if (rules.finishWithin !== undefined) out.push(row('finishWithin', 'nav.rule.finishWithin', { count: rules.finishWithin }))
  if (rules.maxLineError !== undefined) out.push(row('maxLineError', 'nav.rule.maxLineError', { value: rules.maxLineError }))
  if (rules.maxLineErrorPeak !== undefined) out.push(row('maxLineErrorPeak', 'nav.rule.maxLineErrorPeak', { value: rules.maxLineErrorPeak }))
  if (rules.noCollisions) out.push(row('noCollisions', 'nav.rule.noCollisions'))
  if (rules.maxCollisions !== undefined) out.push(row('maxCollisions', 'nav.rule.maxCollisions', { count: rules.maxCollisions }))
  if (rules.stopGap) out.push(row('stopGap', 'nav.rule.stopGap', { min: rules.stopGap.min ?? 0, max: rules.stopGap.max }))
  if (rules.endInZone) out.push(row('endInZone', 'nav.rule.endInZone'))
  if (rules.finalHeading) out.push(row('finalHeading', 'nav.rule.finalHeading', { deg: rules.finalHeading.deg, tol: rules.finalHeading.tol }))
  if (rules.minDistance !== undefined) out.push(row('minDistance', 'nav.rule.minDistance', { value: rules.minDistance }))
  if (rules.maxDistance !== undefined) out.push(row('maxDistance', 'nav.rule.maxDistance', { value: rules.maxDistance }))
  if (rules.lampRule) out.push(row('lampRule', 'nav.rule.lampRule', { delay: rules.lampRule.delay }))
  if (rules.programEnds) out.push(row('programEnds', 'nav.rule.programEnds'))
  if (rules.maxBlocks !== undefined) out.push(row('maxBlocks', 'nav.rule.maxBlocks', { count: rules.maxBlocks }))
  if (rules.mustUseLoop) out.push(row('mustUseLoop', 'nav.rule.mustUseLoop'))
  if (rules.mustUseConditional) out.push(row('mustUseConditional', 'nav.rule.mustUseConditional'))
  if (rules.mustUseFunction) out.push(row('mustUseFunction', 'nav.rule.mustUseFunction'))
  if (rules.mustUseProportional) out.push(row('mustUseProportional', 'nav.rule.mustUseProportional'))
  if (rules.mustUseSensors) out.push(row('mustUseSensors', 'nav.rule.mustUseSensors', { names: rules.mustUseSensors.map((s) => `${s}()`).join(', ') }))
  return out
}

/**
 * robot_nav: write a program (blocks or Python-like text), watch the robot run it in a top-down arena, see its sensors, then
 * press Check. The robot runs HERE for practice, on the world shown (the shared engine); Check is judged by the shared checker
 * (in the browser for the demo, on the server otherwise), which also tries the hidden worlds.
 */
export default function RobotNavWorkspace({ spec, answer, onChange, feedback, lessonId, taskId, saved = 0 }) {
  const { t } = useTranslation()
  const uid = useId().replace(/:/g, '')
  const reducedMotion = useReducedMotion()
  const announcer = useAnnouncer()
  const sumo = spec.beat !== undefined // robot_sumo: the same workspace, with a ring, an opponent and matches to win
  const type = sumo ? 'robot_sumo' : 'robot_nav'
  const mode = answer?.mode === 'text' ? 'text' : 'blocks'
  const modes = spec.mode === 'both' ? ['blocks', 'text'] : [spec.mode === 'text' ? 'text' : 'blocks']
  const world = useMemo(() => {
    try {
      return normalizeNavWorld(spec.world)
    } catch {
      return null
    }
  }, [spec.world])
  const toolbox = useMemo(() => buildNavToolbox(spec.allowedBlocks, Object.fromEntries(['move', 'sensing', 'loops', 'decisions', 'functions', 'variables'].map((k) => [k, t(`blocks.category.${k}`)]))), [spec.allowedBlocks, t])
  const starter = useMemo(() => emptyAnswer(spec), [spec])
  const choices = useMemo(() => (world ? graphChoices(world) : []), [world])
  const [graphSel, setGraphSel] = useState(() => (spec.graph?.length ? spec.graph : choices.slice(0, 2)))
  const [tab, setTab] = useState('arena')
  const [run, setRun] = useState(null)
  const [problems, setProblems] = useState([])
  const [switchNote, setSwitchNote] = useState('')
  const lastProgram = useRef(programKey(answer))
  const lastEventT = useRef(-1)

  const compiled = useMemo(() => compileAnswer(answer), [answer])
  const frames = run?.frames ?? []
  const play = useNavPlayback(frames.length, reducedMotion)
  const playRef = useRef(play)
  playRef.current = play
  const idle = useMemo(() => (world ? runProgram({ functions: {}, main: [] }, spec.world).frames[0] : null), [world, spec.world])
  const frame = run ? frames[play.index] : idle
  const events = useMemo(() => (run ? runEvents(run) : []), [run])
  const blocksNow = compiled.errors.length ? null : countStatements(compiled.program)

  // Any edit of the program puts the robot back at the start. (The metrics kept in the answer are not an edit.)
  useEffect(() => {
    const key = programKey(answer)
    if (lastProgram.current === key) return
    lastProgram.current = key
    setRun(null)
    play.reset()
    setProblems([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer])

  const build = useCallback(() => {
    const out = compileAnswer(answer)
    if (out.errors.length) {
      setProblems(out.errors)
      setRun(null)
      return null
    }
    setProblems([])
    const result = runProgram(out.program, spec.world)
    setRun(result)
    lastEventT.current = -1
    return result
  }, [answer, spec.world])

  const doRun = () => {
    const built = build()
    if (!built) return
    play.seek(0)
    announcer.say(t('nav.live.started'))
    // Playing starts after the new frames are in place (the next render), so it uses the latest player.
    setTimeout(() => playRef.current.play(), 0)
  }
  const doToggle = () => {
    if (!run) return doRun()
    if (play.playing) play.pause()
    else if (play.atEnd) doRun()
    else play.play()
    return undefined
  }
  const doStep = () => {
    if (!run) {
      const built = build()
      if (!built) return
      play.seek(0)
      setTimeout(() => playRef.current.step(), 0)
      return
    }
    play.step()
  }
  const doReset = () => {
    play.reset()
    setRun(null)
    setProblems([])
    announcer.say(t('nav.live.wasReset'))
  }

  const finished = Boolean(run) && play.atEnd
  // While the robot runs, the block or line it is on is outlined; at the end only the one that caused an error is.
  const stmt = run && !finished ? frame?.stmt ?? null : run && finished ? run.outcome.stmt : null
  const runLine = mode === 'text' && stmt && String(stmt).startsWith('L') ? Number(String(stmt).slice(1)) : null
  const errorLines = mode === 'text' ? problems.map((p) => p.line).filter(Boolean) : []
  const trail = useMemo(() => (run ? frames.slice(0, play.index + 1).map((f) => [f.x, f.y]) : []), [run, frames, play.index])
  const outcome = finished ? outcomeText(run, run.world) : null
  const outcomeSentence = outcome ? sayOutcome(t, outcome) : ''
  const failure = finished && run.outcome.failure && run.outcome.end !== 'reached_goal' ? run.outcome.failure : null

  // The outcome of the last practice run goes into the answer too (for the teacher's eyes; the marker works it out again and ignores it).
  useEffect(() => {
    if (!run) return
    const metrics = { end: run.outcome.end, time: Math.round(run.metrics.time * 100) / 100, collisions: run.metrics.collisions, lineErrorMean: Math.round(run.metrics.lineErrorMean * 100) / 100, blocks: run.metrics.blocks }
    if (JSON.stringify(answer?.metrics) !== JSON.stringify(metrics)) onChange({ ...answer, metrics })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run])

  // Screen readers: bumps, the goal and the lost line as they happen; the sentence at the end; one sentence per Step.
  useEffect(() => {
    if (!run || !frame) return
    const prev = lastEventT.current
    for (const e of events) if (e.t > prev && e.t <= frame.t) announcer.say(t(e.key, e.values))
    lastEventT.current = frame.t
    if (play.index >= frames.length - 1) announcer.say(sayOutcome(t, outcomeText(run, run.world)))
    else if (!play.playing && play.index > 0) {
      const ft = frameText(frame)
      announcer.say(`${t(ft.key, ft.values)} ${ft.parts.map((p) => `${t(`nav.sensor.${p.sensor}`)} ${p.value}`).join(', ')}`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play.index, run])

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

  const onKeyDown = (e) => {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return
    const handled = {
      ' ': doToggle, Enter: doToggle, '.': doStep, r: doReset, R: doReset,
      '+': () => play.setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(play.speed) + 1)]),
      '=': () => play.setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(play.speed) + 1)]),
      '-': () => play.setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(play.speed) - 1)]),
      ArrowRight: () => run && play.seek(play.index + 5), ArrowLeft: () => run && play.seek(play.index - 5),
    }[e.key]
    if (!handled) return
    e.preventDefault()
    handled()
  }

  if (!world) return <div className="task-body"><p className="task-error" role="alert">{t('nav.brokenWorld')}</p></div>

  const rules = spec.rules ?? {}
  const verdict = (name) => feedback?.rules?.find((r) => r.rule === name)
  const mark = (v) => (v === undefined ? '☐' : v.ok ? '✓' : '✗')
  const rows = goalRows(t, rules, spec)
  const hasLine = world.lines.length > 0
  const metricsNow = run && finished ? run.metrics : null

  return (
    <div className="task-body nav-ws">
      <Prompt text={spec.prompt} />
      <div className="nav-arenabox">
        <div className="nav-tabs" role="tablist" aria-label={t('nav.tabs.label')}>
          {['arena', 'graph'].map((id) => (
            <button key={id} type="button" role="tab" id={`${uid}-tab-${id}`} aria-selected={tab === id} aria-controls={`${uid}-panel-${id}`} className={`btn btn-small${tab === id ? ' is-active' : ''}`} onClick={() => setTab(id)}>
              {t(`nav.tabs.${id}`)}
            </button>
          ))}
        </div>
        <div role="tabpanel" id={`${uid}-panel-arena`} aria-labelledby={`${uid}-tab-arena`} hidden={tab !== 'arena'}>
          <figure
            className="nav-figure"
            tabIndex={0}
            onKeyDown={onKeyDown}
            aria-keyshortcuts="Space . R + - ArrowLeft ArrowRight"
            aria-label={t('nav.arena.focusLabel')}
            data-testid="nav-arena"
          >
            <NavArena world={run?.world ?? world} frame={frame} trail={trail} failure={failure} label={t('nav.arena.summaryAt', { width: Math.round(world.width), height: Math.round(world.height), x: Math.round(frame.x), y: Math.round(frame.y), heading: Math.round(((frame.h % 360) + 360) % 360) })} />
            <figcaption className="nav-keys">{t('nav.arena.keys')}</figcaption>
          </figure>
        </div>
        <div role="tabpanel" id={`${uid}-panel-graph`} aria-labelledby={`${uid}-tab-graph`} hidden={tab !== 'graph'}>
          <NavGraph world={world} frames={frames} available={choices} selected={graphSel} onSelect={setGraphSel} cursorT={run ? frame.t : null} />
        </div>
      </div>

      <div className="nav-side">
        <div className="robot-controls nav-controls" role="group" aria-label={t('nav.controls.label')}>
          <button type="button" className="btn btn-primary" onClick={doToggle}>{play.playing ? t('nav.controls.pause') : run && !play.atEnd ? t('nav.controls.resume') : run ? t('nav.controls.again') : t('nav.controls.run')}</button>
          <button type="button" className="btn" onClick={doStep} disabled={finished}>{t('nav.controls.step')}</button>
          <button type="button" className="btn" onClick={doReset} disabled={!run && problems.length === 0}>{t('nav.controls.reset')}</button>
          <div className="nav-speeds" role="group" aria-label={t('nav.controls.speed')}>
            {SPEEDS.map((s) => <button key={s} type="button" className="btn btn-small" aria-pressed={play.speed === s} onClick={() => play.setSpeed(s)}>{s}×</button>)}
          </div>
        </div>
        {run && (
          <label className="nav-replay">
            {t('nav.controls.replay')}
            <input type="range" min="0" max={Math.max(0, frames.length - 1)} value={play.index} onChange={(e) => play.seek(Number(e.target.value))} aria-valuetext={t('nav.controls.replayAt', { time: frame.t.toFixed(1) })} />
            <span aria-hidden="true">{frame.t.toFixed(1)} {t('nav.strip.seconds')}</span>
          </label>
        )}
        <SensorStrip world={world} frame={frame} uid={uid} />
        <div className="robot-counters" aria-label={t('nav.counters.label')}>
          <span>{t('nav.counters.limit', { limit: world.maxTime })}</span>
          <span>{blocksNow === null ? t('robot.counters.blocksUnknown') : rules.maxBlocks !== undefined ? t('robot.counters.blocksMax', { used: blocksNow, max: rules.maxBlocks }) : t('robot.counters.blocks', { used: blocksNow })}</span>
          {metricsNow && <span>{t('nav.counters.distance', { value: Math.round(metricsNow.distance) })}</span>}
          {metricsNow && hasLine && <span>{t('nav.counters.lineError', { mean: metricsNow.lineErrorMean.toFixed(1), max: metricsNow.lineErrorMax.toFixed(1) })}</span>}
          {metricsNow && <span>{t('nav.counters.bumps', { count: metricsNow.collisions })}</span>}
        </div>
        {outcome && <p className={`robot-message is-${outcome.tone}`}>{outcomeSentence}</p>}
        {problems.length > 0 && (
          <ul className="robot-errors" role="alert">
            {problems.slice(0, 4).map((p, i) => <li key={i} lang={isTranslated(p) ? undefined : 'en'}>{errorText(t, p)}</li>)}
          </ul>
        )}
        <Live message={announcer.message} visible={false} />
        <ChallengePanel spec={spec} type={type} feedback={feedback} />
        <ClassStatPanel spec={spec} type={type} lessonId={lessonId} taskId={taskId} value={feedback?.metrics?.[spec.challenge?.metric]} passed={Boolean(feedback?.challenge?.stars >= 1 && feedback?.rules?.every((r) => r.ok))} saved={saved} />
        <div className="robot-goals-box">
          <h3>{t('nav.goals.title')}</h3>
          <ul className="robot-goals">
            {rows.map(([name, text]) => {
              const v = verdict(name)
              return (
                <li key={name}>
                  <span className="mark" aria-hidden="true">{mark(v)}</span>
                  <span className="sr-only">{v === undefined ? t('robot.goals.todo') : v.ok ? t('tasks.common.correct') : t('tasks.common.notYet')}</span>
                  <span>{text}{v && v.actual !== null && v.actual !== undefined && typeof v.actual === 'number' && <span className="nav-actual"> ({t('nav.goals.measured', { value: v.actual })})</span>}</span>
                </li>
              )
            })}
          </ul>
          {spec.hiddenCount > 0 && <p className="robot-hidden-note">{t('nav.goals.hidden', { count: spec.hiddenCount })}</p>}
          {sumo && <p className="robot-hidden-note">{t('nav.goals.opponents', { count: spec.opponentCount })}</p>}
          {spec.allowedBlocks?.length > 0 && mode === 'text' && <p className="robot-hidden-note">{t('robot.goals.allowedText')}</p>}
          {feedback?.stage === 'ran' && (
            <>
              {feedback.notAllowed?.length > 0 && <p className="task-error" role="alert">{t('robot.feedback.notAllowed', { names: feedback.notAllowed.map((n) => t(`nav.blockName.${n}`, { defaultValue: n })).join(', ') })}</p>}
              {feedback.matches && (
                <ul className="robot-worlds">
                  {feedback.matches.map((m) => (
                    <li key={m.number}>
                      <span className="mark" aria-hidden="true">{m.result === 'won' ? '✓' : '✗'}</span>
                      <span>{t('nav.sumo.match', { number: m.number })}: {t(`nav.sumo.${m.result}`, { time: m.time })}{m.strategy ? ` (${t(`nav.sumo.strategy.${m.strategy}`)})` : ''}</span>
                    </li>
                  ))}
                </ul>
              )}
              <ul className="robot-worlds">
                {(feedback.worlds ?? []).map((w, i) => (
                  <li key={i}>
                    <span className="mark" aria-hidden="true">{w.passed ? '✓' : '✗'}</span>
                    <span>{w.hidden ? t('robot.feedback.hiddenWorld', { number: i }) : t('robot.feedback.yourWorld')}: {w.passed ? t('robot.feedback.worldPassed') : t(`nav.feedback.end.${w.end}`, { defaultValue: t('robot.feedback.worldFailed') })}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {feedback?.stage === 'invalid' && (
            <ul className="robot-errors" role="alert">{feedback.errors.map((e, i) => <li key={i}>{errorText(t, e)}</li>)}</ul>
          )}
        </div>
      </div>

      <div className="robot-editor nav-editor">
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
              blockSet="nav"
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

