// Reading a circuit: validation of the JSON a student's answer holds, and the nets (groups of terminals joined by wires).
//
//   circuit = { parts: [{ id, type, x?, y?, volts? | ohms? | closed? | pressed? | light? }], wires: [{ a: "led1.a", b: "r1.2" }] }
//
// A wire joins two terminals ("partId.terminal"). Wires are ideal. There is no wire "part": the wire list is the netlist.
import { BATTERY_VOLTS, ID, LIMITS, PART_TYPES, RESISTOR_OHMS, TERMINALS, compareIds } from './parts.js'

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const num = (v) => typeof v === 'number' && Number.isFinite(v)

/** The problems with a circuit's shape (empty list = a circuit the solver can use). Never throws. */
export function circuitProblems(circuit, options = {}) {
  const problems = []
  if (!isObj(circuit)) return ['the circuit must be an object']
  const { parts, wires } = circuit
  if (!Array.isArray(parts) || parts.length > LIMITS.parts) return [`parts must be a list of at most ${LIMITS.parts}`]
  if (!Array.isArray(wires) || wires.length > LIMITS.wires) return [`wires must be a list of at most ${LIMITS.wires}`]
  const ids = new Set()
  const batteryVolts = options.batteryVolts ?? BATTERY_VOLTS
  const resistorOhms = options.resistorOhms ?? RESISTOR_OHMS
  for (const p of parts) {
    if (!isObj(p) || typeof p.id !== 'string' || !ID.test(p.id) || !PART_TYPES.includes(p.type) || !new RegExp(`^${p.type}[0-9]{1,3}$`).test(p.id)) {
      problems.push('a part is not valid')
      continue
    }
    if (ids.has(p.id)) problems.push(`part ${p.id} is used twice`)
    ids.add(p.id)
    if (p.type === 'battery' && !batteryVolts.includes(p.volts)) problems.push(`${p.id}: a battery is ${batteryVolts.join(', ')} volts`)
    if (p.type === 'resistor' && !resistorOhms.includes(p.ohms)) problems.push(`${p.id}: that resistor value is not on offer`)
    if (p.closed !== undefined && typeof p.closed !== 'boolean') problems.push(`${p.id}: closed must be true or false`)
    if (p.pressed !== undefined && typeof p.pressed !== 'boolean') problems.push(`${p.id}: pressed must be true or false`)
    if (p.light !== undefined && !(num(p.light) && p.light >= 0 && p.light <= 100)) problems.push(`${p.id}: light must be 0 to 100`)
    for (const k of ['x', 'y']) if (p[k] !== undefined && !num(p[k])) problems.push(`${p.id}: ${k} must be a number`)
  }
  const type = (id) => parts.find((p) => p.id === id)?.type
  const seen = new Set()
  for (const w of wires) {
    if (!isObj(w) || typeof w.a !== 'string' || typeof w.b !== 'string') { problems.push('a wire is not valid'); continue }
    for (const end of [w.a, w.b]) {
      const [id, term] = end.split('.')
      if (!ids.has(id) || !TERMINALS[type(id)]?.includes(term)) problems.push(`a wire goes to ${end.slice(0, 20)}, which is not a terminal`)
    }
    const key = [w.a, w.b].sort().join('|')
    if (seen.has(key)) problems.push('a wire is drawn twice')
    seen.add(key)
  }
  return problems.slice(0, 10)
}

/** Parts sorted by id (led1, led2, led10), each with its numbers filled in. */
export function sortedParts(circuit) {
  return [...circuit.parts].sort((a, b) => compareIds(a.id, b.id))
}

/**
 * The nets: groups of terminals that wires join together. Returns { netOf(ref) -> number, count, groups: [[ref, ...]] }.
 * Terminals with no wire are a net of their own.
 */
export function buildNets(circuit) {
  const parent = new Map()
  const find = (x) => {
    let root = x
    while (parent.get(root) !== root) root = parent.get(root)
    while (parent.get(x) !== root) { const next = parent.get(x); parent.set(x, root); x = next }
    return root
  }
  const refs = []
  for (const p of sortedParts(circuit)) for (const t of TERMINALS[p.type]) { const ref = `${p.id}.${t}`; parent.set(ref, ref); refs.push(ref) }
  for (const w of circuit.wires) if (parent.has(w.a) && parent.has(w.b)) parent.set(find(w.a), find(w.b))
  const index = new Map()
  const groups = []
  for (const ref of refs) {
    const root = find(ref)
    if (!index.has(root)) { index.set(root, groups.length); groups.push([]) }
    groups[index.get(root)].push(ref)
  }
  return { netOf: (ref) => index.get(find(ref)), count: groups.length, groups }
}

/** A readable list of the connections, for people who cannot see the picture (and for the teacher's view). */
export function describeNetlist(circuit, nameOf, wordsOf) {
  const lines = []
  const parts = sortedParts(circuit)
  const word = (ref) => { const [id, t] = ref.split('.'); const p = parts.find((x) => x.id === id); return `${nameOf(p)} ${wordsOf(p.type, t)}` }
  for (const w of circuit.wires) lines.push(`${word(w.a)} ↔ ${word(w.b)}`)
  return lines
}
