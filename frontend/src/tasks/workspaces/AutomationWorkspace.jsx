import { Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildAutoToolbox } from '../../blocks/autoCatalog.js'
import { setAutoContext } from '../../blocks/autoBlocks.js'
import CodeEditor from '../../components/CodeEditor.jsx'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { checkNames, clockText, compileAnswer, countStatements, createSim, emptyBlocks, normalizeEnv, printProgram, runProgram } from '../checkers/auto/index.js'
import { convertAnswer, emptyAnswer } from '../checkers/automation.js'
import { Live, Prompt, useAnnouncer } from '../common.jsx'
import AutoGauges, { AutoClock } from '../auto/AutoGauges.jsx'
import AutoGraph from '../auto/AutoGraph.jsx'
import AutoScene from '../auto/AutoScene.jsx'
import { SPEEDS, explainRun, labelOf, runEvents, stateOf } from '../auto/describe.js'
import goalText from '../auto/goalText.js'
import { usePlayback } from '../auto/usePlayback.js'
import '../auto/auto.css'

const BlocklyEditor = lazy(() => import('../../components/BlocklyEditor.jsx'))

const programKey = (answer) => (answer?.mode === 'text' ? `t:${answer.text ?? ''}` : `b:${JSON.stringify(answer?.blocks ?? null)}`)

/** Parse, block and name errors: the common ones are translated, the rest stay in English (they name the line). */
const TRANSLATED = ['unknown_word', 'unexpected_indent', 'expected_indent', 'indent', 'not_available', 'missing_value', 'no_start', 'unknown_block', 'unknown_function', 'type_mismatch']
const OWN = ['unknown_sensor', 'unknown_actuator', 'sensor_not_allowed', 'actuator_not_allowed', 'unknown_state', 'wrong_kind']
export function errorText(t, error) {
  const line = error.line ?? Number(String(error.id ?? '').slice(1))
  if (OWN.includes(error.code)) {
    const key = error.code === 'wrong_kind' ? `wrong_kind_${error.sub ?? 'has_states'}` : error.code
    return t(`auto.error.${key}`, { line: line || '', word: error.word ?? '', list: error.list ?? '', guess: error.guess ?? '', machine: error.machine ?? '', state: error.state ?? '', defaultValue: error.message })
  }
  if (!TRANSLATED.includes(error.code)) return error.message
  const key = error.code === 'unknown_word' && error.suggestion ? 'unknown_word_suggest' : error.code
  return t(`robot.error.${key}`, { line, word: error.word ?? '', suggestion: error.suggestion ?? '', defaultValue: error.message })
}
const isTranslated = (error) => TRANSLATED.includes(error.code) || OWN.includes(error.code)

/**
 * automation: write a control program (blocks or Python-like text), watch the machine run it (a greenhouse, a junction, a door, an
 * alarm), see gauges and a graph, then press Check. The machine runs HERE for practice, on the scenario shown (the shared engine);
 * Check is judged by the shared checker (in the browser for the demo, on the server otherwise), which also tries the hidden scenarios.
 */
export default function AutomationWorkspace({ spec, answer, onChange, feedback }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'ar' ? 'ar' : 'en'
  const uid = useId().replace(/:/g, '')
  const reducedMotion = useReducedMotion()
  const announcer = useAnnouncer()
  const mode = answer?.mode === 'text' ? 'text' : 'blocks'
  const modes = spec.mode === 'both' ? ['blocks', 'text'] : [spec.mode === 'text' ? 'text' : 'blocks']
  const env = useMemo(() => {
    try {
      return normalizeEnv(spec.env, spec.schedule)
    } catch {
      return null
    }
  }, [spec.env, spec.schedule])

  // The editor's drop-downs list this task's sensors and machines (the ones the task allows).
  const api = spec.api ?? {}
  if (env) {
    setAutoContext({
      sensors: env.sensors.filter((s) => !api.sensors || api.sensors.includes(s.name)).map((s) => ({ name: s.name, label: labelOf(s, lang) })),
      actuators: env.actuators.filter((a) => !api.actuators || api.actuators.includes(a.name)).map((a) => ({ name: a.name, label: labelOf(a, lang), kind: a.kind, states: a.states })),
    })
  }
  const toolbox = useMemo(() => buildAutoToolbox(spec.allowedBlocks, Object.fromEntries(['machines', 'sensing', 'loops', 'decisions', 'functions', 'variables'].map((k) => [k, t(`blocks.auto.category.${k}`)]))), [spec.allowedBlocks, t])
  const starter = useMemo(() => emptyAnswer(spec), [spec])
  const keyVars = useMemo(() => (env ? (spec.graph?.length ? spec.graph : env.keyVars).slice(0, 3) : []), [env, spec.graph])
  const [run, setRun] = useState(null)
  const [problems, setProblems] = useState([])
  const [switchNote, setSwitchNote] = useState('')
  const [tab, setTab] = useState('machine')
  const lastProgram = useRef(programKey(answer))
  const lastT = useRef(-1)

  const compiled = useMemo(() => compileAnswer(answer), [answer])
  const frames = run?.frames ?? []
  const play = usePlayback(frames.length, reducedMotion)
  const playRef = useRef(play)
  playRef.current = play
  const idleFrame = useMemo(() => {
    if (!env) return null
    const sim = createSim(env)
    return { t: 0, v: Array.from(sim.s.v), a: Array.from(sim.s.a), stmt: null, ev: null }
  }, [env])
  const frame = run ? frames[play.index] : idleFrame
  const state = useMemo(() => (env && frame ? stateOf(env, frame) : null), [env, frame])
  const events = useMemo(() => (run ? runEvents(run, lang) : []), [run, lang])
  const changeFrames = useMemo(() => (run ? [...new Set(events.map((e) => Math.round(e.t / env.dt)))].sort((a, b) => a - b) : []), [run, events, env])
  const blocksNow = compiled.errors.length ? null : countStatements(compiled.program)

  // Any edit of the program puts the machine back at the start. (The metrics kept in the answer are not an edit.)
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
    const errors = out.errors.length ? out.errors : checkNames(out.program, env, spec.api)
    if (errors.length) {
      setProblems(errors)
      setRun(null)
      return null
    }
    setProblems([])
    const result = runProgram(out.program, env)
    setRun(result)
    lastT.current = -1
    return result
  }, [answer, env, spec.api])

  const doRun = () => {
    const built = build()
    if (!built) return
    play.seek(0)
    announcer.say(t('auto.live.started'))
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
    const go = () => {
      const now = playRef.current.index
      const next = changeFrames.find((k) => k > now)
      playRef.current.seek(next ?? Math.min(playRef.current.last, now + Math.max(1, Math.ceil(playRef.current.last / 20))))
    }
    if (!run) {
      if (!build()) return
      play.seek(0)
      setTimeout(go, 0)
      return
    }
    play.pause()
    go()
  }
  const doReset = () => {
    play.reset()
    setRun(null)
    setProblems([])
    announcer.say(t('auto.live.wasReset'))
  }

  const finished = Boolean(run) && play.atEnd
  const stmt = run && !finished ? frame?.stmt ?? null : run && finished ? run.outcome.stmt : null
  const runLine = mode === 'text' && stmt && String(stmt).startsWith('L') ? Number(String(stmt).slice(1)) : null
  const errorLines = mode === 'text' ? problems.map((p) => p.line).filter(Boolean) : []
  const sentences = finished ? explainRun(run, lang) : []

  // The outcome of the last practice run goes into the answer too (for the teacher's eyes; the marker works it out again and ignores it).
  useEffect(() => {
    if (!run) return
    const metrics = { end: run.outcome.end, blocks: run.metrics.blocks, switches: Object.values(run.metrics.switches).reduce((x, y) => x + y, 0) }
    if (JSON.stringify(answer?.metrics) !== JSON.stringify(metrics)) onChange({ ...answer, metrics })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run])

  // Screen readers: events, machines switching and the safe band as they happen; the sentences at the end.
  useEffect(() => {
    if (!run || !frame) return
    const prev = lastT.current
    const due = events.filter((e) => e.t > prev && e.t <= frame.t)
    due.slice(0, 3).forEach((e) => announcer.say(t(e.key, e.values)))
    if (due.length > 3) announcer.say(t('auto.live.more', { count: due.length - 3 }))
    lastT.current = frame.t
    if (play.index >= frames.length - 1) announcer.say(explainRun(run, lang).map((s) => t(s.key, s.values)).join(' '))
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
      ArrowRight: () => run && play.seek(play.index + Math.ceil(frames.length / 40)), ArrowLeft: () => run && play.seek(play.index - Math.ceil(frames.length / 40)),
    }[e.key]
    if (!handled) return
    e.preventDefault()
    handled()
  }

  if (!env) return <div className="task-body"><p className="task-error" role="alert">{t('auto.brokenEnv')}</p></div>

  const goals = spec.goals ?? []
  const verdict = (i) => feedback?.goals?.find((g) => g.index === i)
  const mark = (v) => (v === undefined ? '☐' : v.ok ? '✓' : '✗')
  const sceneLabel = t('auto.scene.label', { title: env.title ?? t(`auto.scene.${env.scene ?? 'greenhouse'}`), time: state ? state.t : 0 })

  return (
    <div className="task-body nav-ws auto-ws">
      <Prompt text={spec.prompt} />
      <div className="nav-arenabox">
        <div className="auto-top">
          <div className="nav-tabs" role="tablist" aria-label={t('auto.tabs.label')}>
            {['machine', 'graph'].map((id) => (
              <button key={id} type="button" role="tab" id={`${uid}-tab-${id}`} aria-selected={tab === id} aria-controls={`${uid}-panel-${id}`} className={`btn btn-small${tab === id ? ' is-active' : ''}`} onClick={() => setTab(id)}>
                {t(`auto.tabs.${id}`)}
              </button>
            ))}
          </div>
          {state && <AutoClock env={env} t={state.t} />}
        </div>
        <div role="tabpanel" id={`${uid}-panel-machine`} aria-labelledby={`${uid}-tab-machine`} hidden={tab !== 'machine'}>
          <figure className="nav-figure" tabIndex={0} onKeyDown={onKeyDown} aria-keyshortcuts="Space . R + - ArrowLeft ArrowRight" aria-label={t('auto.scene.focusLabel')} data-testid="auto-scene">
            {state && <AutoScene env={env} state={state} label={sceneLabel} />}
            <figcaption className="nav-keys">{t('auto.scene.keys')}</figcaption>
          </figure>
          {state && <AutoGauges env={env} state={state} names={keyVars} lang={lang} />}
        </div>
        <div role="tabpanel" id={`${uid}-panel-graph`} aria-labelledby={`${uid}-tab-graph`} hidden={tab !== 'graph'}>
          {run ? <AutoGraph run={run} names={keyVars} cursor={frame.t} lang={lang} /> : <p className="muted">{t('auto.graph.empty')}</p>}
        </div>
      </div>

      <div className="nav-side">
        <div className="robot-controls nav-controls" role="group" aria-label={t('auto.controls.label')}>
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
            <input type="range" min="0" max={Math.max(0, frames.length - 1)} value={play.index} onChange={(e) => play.seek(Number(e.target.value))} aria-valuetext={t('auto.controls.replayAt', { time: clockText(env, frame.t) })} />
            <span aria-hidden="true" dir="ltr">{clockText(env, frame.t)}</span>
          </label>
        )}
        <div className="robot-counters" aria-label={t('auto.counters.label')}>
          <span>{blocksNow === null ? t('robot.counters.blocksUnknown') : t('robot.counters.blocks', { used: blocksNow })}</span>
          {run && finished && Object.entries(run.metrics.switches).map(([name, count]) => <span key={name}>{t('auto.counters.switches', { machine: labelOf(env.actuators[env.actIndex[name]], lang), count })}</span>)}
          {run && finished && env.resourceNames.map((r) => <span key={r}>{t('auto.counters.resource', { resource: t(`auto.resource.${r}`, { defaultValue: r }), value: Math.round(run.metrics.resources[r] * 10) / 10 })}</span>)}
        </div>
        {finished && sentences.length > 0 && (
          <ul className="auto-feedback robot-message is-info" aria-label={t('auto.explain.title')}>
            {sentences.map((s, i) => <li key={i}>{t(s.key, s.values)}</li>)}
          </ul>
        )}
        {problems.length > 0 && (
          <ul className="robot-errors" role="alert">
            {problems.slice(0, 4).map((p, i) => <li key={i} lang={isTranslated(p) ? undefined : 'en'}>{errorText(t, p)}</li>)}
          </ul>
        )}
        <Live message={announcer.message} visible={false} />
        <div className="robot-goals-box">
          <h3>{t('nav.goals.title')}</h3>
          <ul className="robot-goals">
            {goals.map((goal, i) => {
              const v = verdict(i)
              return (
                <li key={i}>
                  <span className="mark" aria-hidden="true">{mark(v)}</span>
                  <span className="sr-only">{v === undefined ? t('robot.goals.todo') : v.ok ? t('tasks.common.correct') : t('tasks.common.notYet')}</span>
                  <span>{goalText(t, goal, env, lang)}{v && typeof v.actual === 'number' && <span className="nav-actual"> ({t('nav.goals.measured', { value: v.actual })})</span>}</span>
                </li>
              )
            })}
          </ul>
          {spec.hiddenCount > 0 && <p className="robot-hidden-note">{t('auto.goals.hidden', { count: spec.hiddenCount })}</p>}
          {spec.allowedBlocks?.length > 0 && mode === 'text' && <p className="robot-hidden-note">{t('robot.goals.allowedText')}</p>}
          {feedback?.stage === 'ran' && (
            <>
              {feedback.notAllowed?.length > 0 && <p className="task-error" role="alert">{t('robot.feedback.notAllowed', { names: feedback.notAllowed.map((n) => t(`blocks.auto.name.${n}`, { defaultValue: n })).join(', ') })}</p>}
              <ul className="robot-worlds auto-scenarios">
                {(feedback.scenarios ?? []).map((s, i) => (
                  <li key={i}>
                    <span className="mark" aria-hidden="true">{s.passed ? '✓' : '✗'}</span>
                    <span>{s.hidden ? t('auto.feedback.hiddenScenario', { number: i }) : t('auto.feedback.yourScenario')}: {s.passed ? t('auto.feedback.passed') : s.end === 'error' ? t('auto.feedback.error') : t('auto.feedback.failed')}</span>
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
              blockSet="auto"
              toolbox={toolbox}
              value={answer?.blocks ?? null}
              starter={starter.mode === 'blocks' ? starter.blocks : emptyBlocks()}
              onChange={(blocks) => onChange({ mode: 'blocks', blocks })}
              renderText={(s) => printProgram(compileAnswer({ mode: 'blocks', blocks: s }).program)}
              highlightId={stmt && !String(stmt).startsWith('L') ? stmt : null}
            />
          </Suspense>
        ) : (
          <CodeEditor language="python" value={answer?.text ?? ''} onChange={(text) => onChange({ mode: 'text', text })} label={t('robot.textEditor')} runLine={runLine} errorLines={errorLines} height="16rem" />
        )}
      </div>
    </div>
  )
}
