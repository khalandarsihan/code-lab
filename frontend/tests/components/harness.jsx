import { useState } from 'react'
import { checkTask, emptyAnswer, publicSpec } from '../../src/tasks/checkers/index.js'
import TaskWorkspace from '../../src/tasks/TaskWorkspace.jsx'

/**
 * Mounts one workspace the way the lab does: it gets only the PUBLIC spec, keeps the answer in state, and
 * "Check" runs the shared checker on the FULL spec and hands back the details as feedback.
 */
export function Host({ type, spec, seed = 7, initial }) {
  const pub = publicSpec(type, spec)
  const [answer, setAnswer] = useState(initial ?? emptyAnswer(type, pub))
  const [feedback, setFeedback] = useState(undefined)
  const [result, setResult] = useState(null)
  const check = (override) => {
    const res = checkTask(type, spec, override ?? answer)
    setFeedback(res.details)
    setResult(res)
  }
  return (
    <div>
      <TaskWorkspace type={type} spec={pub} answer={answer} onChange={setAnswer} feedback={feedback} onCheck={check} checking={false} seed={seed} />
      <button onClick={() => check()}>CHECK</button>
      <pre data-testid="answer">{JSON.stringify(answer)}</pre>
      <pre data-testid="result">{result ? JSON.stringify({ passed: result.passed, score: result.score }) : ''}</pre>
    </div>
  )
}

export const answerOf = (screen) => JSON.parse(screen.getByTestId('answer').textContent)
export const resultOf = (screen) => JSON.parse(screen.getByTestId('result').textContent || 'null')
