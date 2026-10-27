import { Suspense, lazy, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { buildNavToolbox } from '../../blocks/navCatalog.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { compileAnswer, countStatements, normalizeNavWorld, printProgram, runProgram } from '../checkers/nav/index.js'
import { graphChoices, outcomeText, sayOutcome } from './describe.js'
import NavArena from './NavArena.jsx'
import NavGraph from './NavGraph.jsx'
import SensorStrip from './SensorStrip.jsx'
import { SPEEDS, useNavPlayback } from './useNavPlayback.js'
import './nav.css'

const BlocklyEditor = lazy(() => import('../../components/BlocklyEditor.jsx'))

/** A teacher's replay of a student's run on the world the student saw: the arena, the sensor strip, a graph and a step slider. */
export function NavReplay({ program, worldSpec }) {
  const { t } = useTranslation()
  const uid = useId().replace(/:/g, '')
  const reduced = useReducedMotion()
  const run = useMemo(() => {
    try {
      return runProgram(program, worldSpec)
    } catch {
      return null
    }
  }, [program, worldSpec])
  const world = useMemo(() => (run ? run.world : normalizeNavWorld(worldSpec)), [run, worldSpec])
  const play = useNavPlayback(run ? run.frames.length : 0, reduced)
  const [sel, setSel] = useState(['vl', 'vr'])
  if (!run) return null
  const frame = run.frames[play.index]
  const finished = play.atEnd
  const outcome = outcomeText(run, run.world)
  const failure = finished && run.outcome.failure && run.outcome.end !== 'reached_goal' ? run.outcome.failure : null
  return (
    <section className="nav-replay-view" aria-label={t('nav.view.replayTitle')}>
      <h4>{t('nav.view.replayTitle')}</h4>
      <p className="muted">{t('nav.view.replayWorld')}</p>
      <NavArena world={run.world} frame={frame} trail={run.frames.slice(0, play.index + 1).map((f) => [f.x, f.y])} failure={failure} />
      <div className="robot-controls nav-controls">
        <button type="button" className="btn" onClick={play.play} disabled={play.playing}>{t('nav.controls.run')}</button>
        <button type="button" className="btn" onClick={play.pause} disabled={!play.playing}>{t('nav.controls.pause')}</button>
        <div className="nav-speeds" role="group" aria-label={t('nav.controls.speed')}>
          {SPEEDS.map((s) => <button key={s} type="button" className="btn btn-small" aria-pressed={play.speed === s} onClick={() => play.setSpeed(s)}>{s}×</button>)}
        </div>
      </div>
      <label className="nav-replay">
        {t('nav.controls.replay')}
        <input type="range" min="0" max={run.frames.length - 1} value={play.index} onChange={(e) => play.seek(Number(e.target.value))} aria-valuetext={t('nav.controls.replayAt', { time: frame.t.toFixed(1) })} />
        <span aria-hidden="true">{frame.t.toFixed(1)} {t('nav.strip.seconds')}</span>
      </label>
      <SensorStrip world={world} frame={frame} uid={uid} />
      <details>
        <summary>{t('nav.tabs.graph')}</summary>
        <NavGraph world={world} frames={run.frames} available={graphChoices(world)} selected={sel} onSelect={setSel} cursorT={frame.t} />
      </details>
      <p className={`robot-message is-${outcome.tone}`}>{sayOutcome(t, outcome)}</p>
    </section>
  )
}

/** A teacher's (or the student's own) READ-ONLY view of a navigation program: the blocks or the text, then a replay of the run. */
export default function NavAnswerView({ spec, answer }) {
  const { t } = useTranslation()
  const compiled = useMemo(() => compileAnswer(answer), [answer])
  const text = answer.mode === 'text' ? String(answer.text ?? '') : printProgram(compiled.program)
  const ok = compiled.errors.length === 0
  return (
    <div className="robot-answer">
      {ok && <p>{t('nav.view.metrics', { blocks: countStatements(compiled.program) })}</p>}
      {answer.mode === 'blocks' ? (
        <Suspense fallback={<p className="muted">{t('robot.loadingBlocks')}</p>}>
          <h4>{t('robot.view.blocksTitle')}</h4>
          <div style={{ height: '18rem' }}>
            <BlocklyEditor readOnly blockSet="nav" toolbox={buildNavToolbox([])} value={answer.blocks} starter={answer.blocks} renderText={(state) => printProgram(compileAnswer({ mode: 'blocks', blocks: state }).program)} compact />
          </div>
        </Suspense>
      ) : (
        <>
          <h4>{t('robot.view.textTitle')}</h4>
          <pre tabIndex={0} dir="ltr" lang="en" className="bl-python">{text.split('\n').map((l, i) => `${String(i + 1).padStart(2, ' ')}  ${l}`).join('\n')}</pre>
        </>
      )}
      {ok ? <NavReplay program={compiled.program} worldSpec={spec.world} /> : <p className="task-error">{t('robot.view.replayError', { message: compiled.errors[0].message })}</p>}
    </div>
  )
}
