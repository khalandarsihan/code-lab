import { Suspense, lazy, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { buildToolbox } from '../../blocks/catalog.js'
import { compileAnswer, countStatements, normalizeWorld, printProgram, runProgram } from '../checkers/robot/index.js'
import RobotReplay from './RobotReplay.jsx'

const BlocklyEditor = lazy(() => import('../../components/BlocklyEditor.jsx'))

/** A teacher's (or the student's own) READ-ONLY view of a robot program: the blocks or the text, then a replay of the run. */
export default function RobotAnswerView({ spec, answer }) {
  const { t } = useTranslation()
  const compiled = useMemo(() => compileAnswer(answer), [answer])
  const text = answer.mode === 'text' ? String(answer.text ?? '') : printProgram(compiled.program)
  const ok = compiled.errors.length === 0
  const steps = useMemo(() => {
    if (!ok) return null
    try {
      return runProgram(compiled.program, normalizeWorld(spec.world)).metrics.steps
    } catch {
      return null
    }
  }, [ok, compiled, spec.world])
  return (
    <div className="robot-answer">
      {ok && steps !== null && <p>{t('robot.view.metrics', { blocks: countStatements(compiled.program), steps })}</p>}
      {answer.mode === 'blocks' ? (
        <Suspense fallback={<p className="muted">{t('robot.loadingBlocks')}</p>}>
          <h4>{t('robot.view.blocksTitle')}</h4>
          <div style={{ height: '18rem' }}>
            <BlocklyEditor readOnly toolbox={buildToolbox([])} value={answer.blocks} starter={answer.blocks} renderText={(state) => printProgram(compileAnswer({ mode: 'blocks', blocks: state }).program)} compact />
          </div>
        </Suspense>
      ) : (
        <>
          <h4>{t('robot.view.textTitle')}</h4>
          <pre tabIndex={0} dir="ltr" lang="en" className="bl-python">{text.split('\n').map((l, i) => `${String(i + 1).padStart(2, ' ')}  ${l}`).join('\n')}</pre>
        </>
      )}
      {ok ? <RobotReplay program={compiled.program} worldSpec={spec.world} /> : <p className="task-error">{t('robot.view.replayError', { message: compiled.errors[0].message })}</p>}
    </div>
  )
}
