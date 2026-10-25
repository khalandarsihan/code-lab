import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { normalizeWorld, runProgram } from '../checkers/robot/index.js'
import { frameAngles, frameText, outcomeText } from './describe.js'
import RobotWorld from './RobotWorld.jsx'
import './robot.css'

/** A teacher's replay of a student's run: the same picture as the student saw, with Play, a step slider and the outcome in words. */
export default function RobotReplay({ program, worldSpec }) {
  const { t } = useTranslation()
  const run = useMemo(() => {
    try {
      const world = normalizeWorld(worldSpec)
      return { world, ...runProgram(program, world) }
    } catch {
      return null
    }
  }, [program, worldSpec])
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const angles = useMemo(() => (run ? frameAngles(run.frames) : []), [run])
  const last = run ? run.frames.length - 1 : 0

  useEffect(() => {
    if (!playing) return undefined
    if (index >= last) {
      setPlaying(false)
      return undefined
    }
    const id = setTimeout(() => setIndex((i) => i + 1), 350)
    return () => clearTimeout(id)
  }, [playing, index, last])

  if (!run) return null
  const frame = run.frames[index]
  const tr = ({ key, values, dirs = [], fallback }) => {
    const v = { ...values }
    for (const d of dirs) v[d] = t(`robot.${v[d]}`)
    return t(key, { ...v, defaultValue: fallback ?? key })
  }
  const outcome = outcomeText(run.outcome, run.metrics, run.world)
  return (
    <section className="robot-replay" aria-label={t('robot.view.replayTitle')}>
      <h4>{t('robot.view.replayTitle')}</h4>
      <p className="muted">{t('robot.view.replayWorld')}</p>
      <RobotWorld world={run.world} frame={frame} angle={angles[index]} moveMs={250} reducedMotion={false} crash={frame.event === 'crash' ? frame.crash : null} />
      <div className="robot-controls">
        <button type="button" className="btn" onClick={() => { if (index >= last) setIndex(0); setPlaying(true) }} disabled={playing}>{t('robot.controls.run')}</button>
        <button type="button" className="btn" onClick={() => setPlaying(false)} disabled={!playing}>{t('robot.controls.pause')}</button>
        <label className="robot-speed">
          {t('robot.counters.steps', { used: frame.step, limit: run.world.stepLimit })}
          <input type="range" min="0" max={last} value={index} onChange={(e) => { setPlaying(false); setIndex(Number(e.target.value)) }} aria-valuetext={tr(frameText(frame))} />
        </label>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{tr(frameText(frame))}</p>
      <p className={`robot-message is-${outcome.tone}`}>{tr(outcome)}</p>
    </section>
  )
}
