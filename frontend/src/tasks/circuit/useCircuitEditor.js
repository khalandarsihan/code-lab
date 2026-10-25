import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BATTERY_VOLTS, RESISTOR_OHMS, TERMINALS, solveCircuit } from '../checkers/circuit/index.js'
import { clampToBoard, freeSlot, nextId } from './board.js'

const DEFAULT_OHMS = 220

/**
 * The state of the circuit editor: the circuit (parts and wires), the switch settings, undo and redo, what is selected, and the
 * live solution. The answer lives in the page (`answer`, `onChange`); this keeps the history and the selection.
 */
export function useCircuitEditor({ spec, answer, onChange }) {
  const [selected, setSelected] = useState(null) // { kind: 'part' | 'wire', id | index }
  const [pending, setPending] = useState(null) // the first terminal of a wire being drawn
  const [drag, setDrag] = useState(null) // { id, x, y } while a part is being dragged
  const [history, setHistory] = useState({ past: [], future: [] })
  const emitted = useRef(answer)

  const circuit = useMemo(() => ({ parts: answer?.parts ?? [], wires: answer?.wires ?? [] }), [answer])
  const inputs = answer?.inputs ?? {}
  const fixedIds = useMemo(() => new Set((spec.fixed ?? []).map((p) => p.id)), [spec.fixed])
  const batteryVolts = spec.batteryVolts ?? BATTERY_VOLTS
  const resistorOhms = spec.resistorOhms ?? RESISTOR_OHMS

  // A new answer from outside (Start again, "use the solution") clears the history and the selection.
  useEffect(() => {
    if (emitted.current === answer) return
    emitted.current = answer
    setHistory({ past: [], future: [] })
    setSelected(null)
    setPending(null)
  }, [answer])

  const emit = useCallback((next) => {
    emitted.current = next
    onChange(next)
  }, [onChange])

  /** A change to the parts or wires: remembered for Undo. */
  const commit = useCallback((parts, wires) => {
    setHistory((h) => ({ past: [...h.past.slice(-49), { parts: circuit.parts, wires: circuit.wires }], future: [] }))
    emit({ parts, wires, inputs, ...(answer?.tested ? { tested: answer.tested } : {}) })
  }, [circuit, inputs, emit, answer])

  const solved = useMemo(() => {
    try {
      return solveCircuit(circuit, inputs)
    } catch {
      return null
    }
  }, [circuit, inputs])

  const countOf = (type) => circuit.parts.filter((p) => p.type === type).length
  const left = (type) => Math.max(0, (spec.parts?.[type] ?? 0) - countOf(type))

  const addPart = (type) => {
    if (left(type) <= 0) return null
    const id = nextId(circuit.parts, type)
    const at = freeSlot(circuit.parts)
    const part = { id, type, ...at }
    if (type === 'battery') part.volts = batteryVolts.includes(4.5) ? 4.5 : batteryVolts[0]
    if (type === 'resistor') part.ohms = resistorOhms.includes(DEFAULT_OHMS) ? DEFAULT_OHMS : resistorOhms[0]
    commit([...circuit.parts, part], circuit.wires)
    setSelected({ kind: 'part', id })
    return part
  }

  const removeSelected = () => {
    if (!selected) return false
    if (selected.kind === 'wire') {
      commit(circuit.parts, circuit.wires.filter((_, i) => i !== selected.id))
    } else {
      if (fixedIds.has(selected.id)) return false
      commit(circuit.parts.filter((p) => p.id !== selected.id), circuit.wires.filter((w) => !w.a.startsWith(`${selected.id}.`) && !w.b.startsWith(`${selected.id}.`)))
    }
    setSelected(null)
    return true
  }

  const connect = (a, b) => {
    if (!a || !b || a === b) return 'same'
    if (circuit.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) return 'twice'
    commit(circuit.parts, [...circuit.wires, { a, b }])
    return 'ok'
  }

  const clickTerminal = (ref) => {
    if (!pending) { setPending(ref); return 'first' }
    const how = connect(pending, ref)
    setPending(null)
    return how
  }

  const setProp = (id, patch) => commit(circuit.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)), circuit.wires)
  // The switch, button and light settings the student has tried are kept in the answer (at most 16, newest last): for the teacher.
  const remember = (settings) => {
    const key = JSON.stringify(settings)
    const old = (answer?.tested ?? []).filter((t) => JSON.stringify(t) !== key)
    return [...old, settings].slice(-16)
  }
  const setInput = (key, value) => {
    const next = { ...inputs, [key]: value }
    emit({ ...circuit, inputs: next, tested: remember(next) })
  }
  const setInputs = (next) => emit({ ...circuit, inputs: { ...next }, tested: remember({ ...next }) })

  const moveTo = (id, x, y) => setDrag({ id, ...clampToBoard(x, y) })
  const dropAt = () => {
    if (!drag) return
    const part = circuit.parts.find((p) => p.id === drag.id)
    if (part && (part.x !== drag.x || part.y !== drag.y)) commit(circuit.parts.map((p) => (p.id === drag.id ? { ...p, x: drag.x, y: drag.y } : p)), circuit.wires)
    setDrag(null)
  }

  const undo = () => {
    if (!history.past.length) return false
    const previous = history.past.at(-1)
    setHistory({ past: history.past.slice(0, -1), future: [{ parts: circuit.parts, wires: circuit.wires }, ...history.future] })
    emit({ ...previous, inputs, ...(answer?.tested ? { tested: answer.tested } : {}) })
    setSelected(null)
    return true
  }
  const redo = () => {
    if (!history.future.length) return false
    const next = history.future[0]
    setHistory({ past: [...history.past, { parts: circuit.parts, wires: circuit.wires }], future: history.future.slice(1) })
    emit({ ...next, inputs, ...(answer?.tested ? { tested: answer.tested } : {}) })
    setSelected(null)
    return true
  }

  // the parts as drawn: the one being dragged is shown where it is now
  const shown = useMemo(() => (drag ? { ...circuit, parts: circuit.parts.map((p) => (p.id === drag.id ? { ...p, x: drag.x, y: drag.y } : p)) } : circuit), [circuit, drag])

  return {
    circuit, shown, inputs, solved, selected, setSelected, pending, setPending, fixedIds, batteryVolts, resistorOhms,
    left, addPart, removeSelected, connect, clickTerminal, setProp, setInput, setInputs, moveTo, dropAt, undo, redo,
    canUndo: history.past.length > 0, canRedo: history.future.length > 0, terminals: (part) => TERMINALS[part.type],
  }
}
