import { Suspense, lazy, useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { setAutoContext } from '../../blocks/autoBlocks.js'
import { buildAutoToolbox } from '../../blocks/autoCatalog.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { checkNames, clockText, compileAnswer, countStatements, normalizeEnv, printProgram, runProgram } from '../checkers/auto/index.js'
import AutoGauges, { AutoClock } from './AutoGauges.jsx'
import AutoGraph from './AutoGraph.jsx'
import AutoScene from './AutoScene.jsx'
import { SPEEDS, explainRun, labelOf, stateOf } from './describe.js'
import { usePlayback } from './usePlayback.js'
import './auto.css'

const BlocklyEditor = lazy(() => import('../../components/BlocklyEditor.jsx'))

/** A teacher's replay of a student's run on the scenario the student saw: the machine, gauges, a graph and a slider. */
export function AutoReplay({ program, spec }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'ar' ? 'ar' : 'en'
  const uid = useId().replace(/:/g, '')
  const reduced = useReducedMotion()
  const env = useMemo(() => {
    try {
      return normalizeEnv(spec.env, spec.schedule)
    } catch {
      return null
    }
  }, [spec])
  const run = useMemo(() => {
    if (!env || checkNames(program, env, spec.api).length) return null
    try {
      return runProgram(program, env)
    } catch {
      return null
    }
  }, [program, env, spec.api])
  const play = usePlayback(run ? run.frames.length : 0, reduced)
  if (!run) return null
  const frame = run.frames[play.index]
  const state = stateOf(env, frame)
  const names = (spec.graph?.length ? spec.graph : env.keyVars).slice(0, 3)
  return (
    <section className="nav-replay-view" aria-label={t('auto.view.replayTitle')}>
      <h4>{t('auto.view.replayTitle')}</h4>
      <p className="muted">{t('auto.view.replayScenario')}</p>
      <AutoClock env={env} t={state.t} />
      <AutoScene env={env} state={state} label={t('auto.scene.label', { title: env.title ?? t(`auto.scene.${env.scene ?? 'greenhouse'}`), time: clockText(env, state.t) })} />
      <AutoGauges env={env} state={state} names={names} lang={lang} />
      <div className="robot-controls nav-controls">
        <button type="button" className="btn" onClick={play.play} disabled={play.playing}>{t('nav.controls.run')}</button>
        <button type="button" className="btn" onClick={play.pause} disabled={!play.playing}>{t('nav.controls.pause')}</button>
        <div className="nav-speeds" role="group" aria-label={t('nav.controls.speed')}>
          {SPEEDS.map((s) => <button key={s} type="button" className="btn btn-small" aria-pressed={play.speed === s} onClick={() => play.setSpeed(s)}>{s}×</button>)}
        </div>
      </div>
      <label className="nav-replay" htmlFor={`${uid}-r`}>
        {t('nav.controls.replay')}
        <input id={`${uid}-r`} type="range" min="0" max={run.frames.length - 1} value={play.index} onChange={(e) => play.seek(Number(e.target.value))} aria-valuetext={t('auto.controls.replayAt', { time: clockText(env, state.t) })} />
        <span aria-hidden="true" dir="ltr">{clockText(env, state.t)}</span>
      </label>
      <details>
        <summary>{t('auto.tabs.graph')}</summary>
        <AutoGraph run={run} names={names} cursor={state.t} lang={lang} />
      </details>
      <ul className="auto-feedback">{explainRun(run, lang).map((s, i) => <li key={i}>{t(s.key, s.values)}</li>)}</ul>
    </section>
  )
}

/** A teacher's (or the student's own) READ-ONLY view of a control program: the blocks or the text, then a replay of the run. */
export default function AutoAnswerView({ spec, answer }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'ar' ? 'ar' : 'en'
  const compiled = useMemo(() => compileAnswer(answer), [answer])
  const text = answer.mode === 'text' ? String(answer.text ?? '') : printProgram(compiled.program)
  const ok = compiled.errors.length === 0
  const env = useMemo(() => {
    try {
      return normalizeEnv(spec.env, spec.schedule)
    } catch {
      return null
    }
  }, [spec])
  if (env) setAutoContext({ sensors: env.sensors.map((s) => ({ name: s.name, label: labelOf(s, lang) })), actuators: env.actuators.map((a) => ({ name: a.name, label: labelOf(a, lang), kind: a.kind, states: a.states })) })
  return (
    <div className="robot-answer">
      {ok && <p>{t('nav.view.metrics', { blocks: countStatements(compiled.program) })}</p>}
      {answer.mode === 'blocks' ? (
        <Suspense fallback={<p className="muted">{t('robot.loadingBlocks')}</p>}>
          <h4>{t('robot.view.blocksTitle')}</h4>
          <div style={{ height: '18rem' }}>
            <BlocklyEditor readOnly blockSet="auto" toolbox={buildAutoToolbox([])} value={answer.blocks} starter={answer.blocks} renderText={(state) => printProgram(compileAnswer({ mode: 'blocks', blocks: state }).program)} compact />
          </div>
        </Suspense>
      ) : (
        <>
          <h4>{t('robot.view.textTitle')}</h4>
          <pre tabIndex={0} dir="ltr" lang="en" className="bl-python">{text.split('\n').map((l, i) => `${String(i + 1).padStart(2, ' ')}  ${l}`).join('\n')}</pre>
        </>
      )}
      {ok ? <AutoReplay program={compiled.program} spec={spec} /> : <p className="task-error">{t('robot.view.replayError', { message: compiled.errors[0].message })}</p>}
    </div>
  )
}
