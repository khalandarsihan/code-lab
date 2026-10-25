import { useMemo } from 'react'
import { circuitProblems, solveCircuit, sortedParts } from '../checkers/circuit/index.js'
import { useCircuitWords } from '../workspaces/CircuitWorkspace.jsx'
import CircuitBoard from './CircuitBoard.jsx'
import './circuit.css'

const LOADS = ['led', 'bulb', 'buzzer', 'fuse']

/** A READ-ONLY view of a circuit for a teacher (or the student after the test): the picture, the state table, and the wiring as a list. */
export default function CircuitAnswerView({ spec, answer }) {
  const { t, nameOf, termOf, stateOf } = useCircuitWords()
  const circuit = useMemo(() => ({ parts: answer.parts ?? [], wires: answer.wires ?? [] }), [answer])
  const problems = useMemo(() => circuitProblems(circuit), [circuit])
  const parts = useMemo(() => (problems.length ? [] : sortedParts(circuit)), [circuit, problems])
  const rows = useMemo(() => {
    if (problems.length) return []
    const situations = spec.situations?.length ? spec.situations : [{ label: t('circuit.view.asLeft'), inputs: answer.inputs ?? {} }]
    return situations.map((s) => ({ label: s.label, solved: solveCircuit(circuit, s.inputs ?? {}, { explain: false }) }))
  }, [circuit, spec, answer, problems, t])
  if (problems.length) return <p className="task-error">{t('circuit.view.broken')}</p>
  const watched = parts.filter((p) => LOADS.includes(p.type))
  const labelOf = (ref) => { const [id, term] = ref.split('.'); const p = parts.find((x) => x.id === id); return p ? `${nameOf(p)}, ${termOf(p, term)}` : ref }
  return (
    <div className="circuit-answer">
      <CircuitBoard circuit={circuit} solved={rows[0]?.solved ?? null} compact />
      {Array.isArray(answer.tested) && answer.tested.length > 0 && <p className="muted">{t('circuit.view.tested', { count: answer.tested.length })}</p>}
      {watched.length > 0 && rows.length > 0 && (
        <table className="circuit-table">
          <caption className="sr-only">{t('circuit.view.table')}</caption>
          <thead>
            <tr><th scope="col">{t('circuit.view.situation')}</th>{watched.map((p) => <th scope="col" key={p.id}>{nameOf(p)}</th>)}<th scope="col">{t('circuit.view.battery')}</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                {watched.map((p) => <td key={p.id}>{stateOf(r.solved.parts[p.id].state)}</td>)}
                <td>{r.solved.short ? t('circuit.view.short') : `${Math.round(r.solved.totalMa * 10) / 10} mA`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <details>
        <summary>{t('circuit.view.wiring', { count: circuit.wires.length })}</summary>
        <ul>{circuit.wires.map((w, i) => <li key={i}>{labelOf(w.a)} ↔ {labelOf(w.b)}</li>)}</ul>
      </details>
    </div>
  )
}
