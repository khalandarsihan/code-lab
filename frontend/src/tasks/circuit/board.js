// Geometry and small helpers for the circuit board: where the terminals are, where a new part goes, how a wire is drawn and which
// way (roughly) the current runs in it. Pure.
import { PART_TYPES, TERMINALS, numberOf } from '../checkers/circuit/index.js'

export const PART_W = 100
export const PART_H = 48
export const GRID = 20
export const BOARD_W = 900
export const BOARD_H = 380
export const snap = (v) => Math.round(v / GRID) * GRID

/** The terminal's place on the board. The first terminal is at the left end of the part, the second at the right end. */
export function terminalPos(part, term) {
  const first = TERMINALS[part.type][0]
  return { x: (part.x ?? 0) + (term === first ? 0 : PART_W), y: (part.y ?? 0) + PART_H / 2 }
}

/** The lowest free number for a new part of this type: led1, led2, ... */
export function nextId(parts, type) {
  const used = new Set(parts.filter((p) => p.type === type).map((p) => numberOf(p.id)))
  let n = 1
  while (used.has(n)) n++
  return `${type}${n}`
}

/** The first free place on a loose grid of slots (6 across, 3 down). */
export function freeSlot(parts) {
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 6; col++) {
      const x = snap(40 + col * 140)
      const y = snap(40 + row * 120)
      if (!parts.some((p) => Math.abs((p.x ?? 0) - x) < PART_W && Math.abs((p.y ?? 0) - y) < PART_H + 20)) return { x, y }
    }
  }
  return { x: snap(40 + (parts.length % 6) * 20), y: snap(40 + (parts.length % 3) * 20) }
}

export const clampToBoard = (x, y) => ({ x: Math.max(0, Math.min(BOARD_W - PART_W, snap(x))), y: Math.max(0, Math.min(BOARD_H - PART_H, snap(y))) })

/**
 * An orthogonal wire between two terminals. `dp` and `dq` say which way each terminal faces (-1 = the left end of its part, +1 = the
 * right end): the wire leaves a terminal outwards, so it does not run across its own part. Two terminals at the same height that
 * face each other are joined by a straight line; if not, the wire goes round below.
 */
export function wirePath(p, q, dp = 1, dq = -1) {
  const sx = p.x + dp * 20
  const ex = q.x + dq * 20
  if (p.y === q.y && ((dp > 0 && dq < 0 && p.x < q.x) || (dp < 0 && dq > 0 && p.x > q.x))) return `M ${p.x} ${p.y} H ${q.x}`
  const mid = p.y === q.y ? p.y + 80 : (p.y + q.y) / 2
  return `M ${p.x} ${p.y} H ${sx} V ${mid} H ${ex} V ${q.y} H ${q.x}`
}

const parseRef = (ref) => ref.split('.')

/**
 * For each wire (in order): how much current runs along it, from its first end to its second (signed amps), taken from the
 * parts at its ends. Where several wires meet this is an estimate, which is all a picture of "current flows here" needs.
 */
export function wireFlows(circuit, solved) {
  const out = (ref) => {
    const [id, term] = parseRef(ref)
    const part = circuit.parts.find((p) => p.id === id)
    const r = solved.parts[id]
    if (!part || !r) return 0
    return term === TERMINALS[part.type][0] ? -r.amps : r.amps // current leaving the part into the wire
  }
  return circuit.wires.map((w) => {
    const cu = out(w.a)
    const cv = out(w.b)
    return Math.abs(cu) >= Math.abs(cv) ? cu : -cv
  })
}

export const PART_ORDER = PART_TYPES
