// The solver. Nodal analysis of the nets (the "modified" part is the battery's small internal resistance, which turns each
// battery into a current source with a conductance, so no extra unknowns are needed), with the LED as a two-piece model:
// off (almost an open switch) below its forward voltage, and above it a fixed forward voltage in series with a small
// resistance. LEDs, bulbs and fuses that are overloaded "burn out" (open) and the circuit is solved again.
//
// What it handles without crashing or returning NaN: open circuits, floating parts, short circuits (flagged, results capped),
// wrong-way LEDs, batteries pushing against each other, parts connected to nothing, huge and tiny resistor values.
//
// Educational approximations, written from scratch: ideal wires, DC only, no capacitors or inductors, no temperature, no
// internal resistance for anything but the battery. Read the README for the limits.
import { MODEL, TERMINALS, partName, sensorOhms } from './parts.js'
import { buildNets, sortedParts } from './model.js'
import { explain } from './explain.js'

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const finite = (v) => (Number.isFinite(v) ? v : 0)

/** Gaussian elimination with partial pivoting. Returns null when the matrix is singular. */
function gauss(A, b) {
  const n = b.length
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r
    if (!(Math.abs(A[pivot][col]) > 1e-300)) return null
    if (pivot !== col) { [A[pivot], A[col]] = [A[col], A[pivot]]; [b[pivot], b[col]] = [b[col], b[pivot]] }
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / A[col][col]
      if (f === 0) continue
      for (let c = col; c < n; c++) A[r][c] -= f * A[col][c]
      b[r] -= f * b[col]
    }
  }
  const x = new Array(n).fill(0)
  for (let r = n - 1; r >= 0; r--) {
    let sum = b[r]
    for (let c = r + 1; c < n; c++) sum -= A[r][c] * x[c]
    x[r] = sum / A[r][r]
  }
  return x.every(Number.isFinite) ? x : null
}

/**
 * @param {object} circuit  { parts, wires } (valid: see circuitProblems)
 * @param {object} inputs   { switch1: true, button1: false, light: 80, sensor1: 20 }  (what the student toggles; anything left out
 *                          comes from the part: closed, pressed, light)
 * @param {object} options  internal "what if" questions: { closeAll, closeOnly, flip: Set, bridge: id, explain: false }
 */
export function solveCircuit(circuit, inputs = {}, options = {}) {
  const parts = sortedParts(circuit)
  const nets = buildNets(circuit)
  const net = (part, t) => nets.netOf(`${part.id}.${t}`)
  const byId = new Map(parts.map((p) => [p.id, p]))

  const lightOf = (p) => {
    const v = inputs[p.id] ?? inputs.light ?? p.light ?? 50
    return clamp(Number(v), 0, 100)
  }
  const isClosed = (p) => {
    if (options.closeAll || options.closeOnly === p.id) return true
    const v = inputs[p.id]
    if (typeof v === 'boolean') return v
    return p.type === 'switch' ? p.closed === true : p.pressed === true
  }

  const burned = new Map() // id -> the current (A) it carried when it burned out
  const ledOn = new Map(parts.filter((p) => p.type === 'led').map((p) => [p.id, false]))
  let voltages = new Array(nets.count).fill(0)
  let unsolvable = false
  let sourceAmps = new Map()

  // ---- elements for the current state --------------------------------------------------------------------------------
  function elements() {
    const list = []
    for (const p of parts) {
      const a = net(p, TERMINALS[p.type][0])
      const b = net(p, TERMINALS[p.type][1])
      if (options.bridge === p.id) { list.push({ id: p.id, k: 'res', a, b, g: 1 / MODEL.switchClosedOhms }); continue } // "what if this part were a wire?"
      if (burned.has(p.id)) { list.push({ id: p.id, k: 'res', a, b, g: MODEL.openSiemens }); continue }
      switch (p.type) {
        case 'battery': list.push({ id: p.id, k: 'source', a, b, volts: p.volts }); break
        case 'resistor': list.push({ id: p.id, k: 'res', a, b, g: 1 / p.ohms }); break
        case 'bulb': list.push({ id: p.id, k: 'res', a, b, g: 1 / MODEL.bulbOhms }); break
        case 'buzzer': list.push({ id: p.id, k: 'res', a, b, g: 1 / MODEL.buzzerOhms }); break
        case 'fuse': list.push({ id: p.id, k: 'res', a, b, g: 1 / MODEL.fuseOhms }); break
        case 'sensor': list.push({ id: p.id, k: 'res', a, b, g: 1 / sensorOhms(lightOf(p)) }); break
        case 'switch':
        case 'button': list.push({ id: p.id, k: 'res', a, b, g: isClosed(p) ? 1 / MODEL.switchClosedOhms : MODEL.openSiemens }); break
        case 'led': {
          const flip = options.flip?.has(p.id)
          list.push({ id: p.id, k: 'led', a: flip ? b : a, b: flip ? a : b, on: ledOn.get(p.id) })
          break
        }
        default: break
      }
    }
    return list
  }

  // One ground per group of connected nets: the minus of a battery if the group has one, else its first net.
  function grounds(list) {
    const parent = Array.from({ length: nets.count }, (_, i) => i)
    const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x] } return x }
    for (const e of list) if (e.k !== 'res' || e.g > 1e-6) parent[find(e.a)] = find(e.b)
    const ground = new Map()
    for (const e of list) if (e.k === 'source' && !ground.has(find(e.b))) ground.set(find(e.b), e.b)
    for (let n = 0; n < nets.count; n++) if (!ground.has(find(n))) ground.set(find(n), n)
    return new Set(ground.values())
  }

  function solveLinear(list) {
    const ground = grounds(list)
    const index = new Array(nets.count).fill(-1)
    let n = 0
    for (let i = 0; i < nets.count; i++) if (!ground.has(i)) index[i] = n++
    if (n === 0) return new Array(nets.count).fill(0)
    const A = Array.from({ length: n }, () => new Array(n).fill(0))
    const rhs = new Array(n).fill(0)
    const stampG = (a, b, g) => {
      const ia = index[a]
      const ib = index[b]
      if (ia >= 0) A[ia][ia] += g
      if (ib >= 0) A[ib][ib] += g
      if (ia >= 0 && ib >= 0) { A[ia][ib] -= g; A[ib][ia] -= g }
    }
    const inject = (node, amps) => { if (index[node] >= 0) rhs[index[node]] += amps }
    for (const e of list) {
      if (e.k === 'res') stampG(e.a, e.b, e.g)
      else if (e.k === 'source') {
        const g = 1 / MODEL.batteryInternalOhms
        stampG(e.a, e.b, g)
        inject(e.a, e.volts * g)
        inject(e.b, -e.volts * g)
      } else if (e.k === 'led') {
        if (e.on) {
          const g = 1 / MODEL.ledDynamicOhms
          stampG(e.a, e.b, g)
          inject(e.a, g * MODEL.ledForwardVolts)
          inject(e.b, -g * MODEL.ledForwardVolts)
        } else stampG(e.a, e.b, MODEL.openSiemens)
      }
    }
    for (let i = 0; i < n; i++) A[i][i] += MODEL.floatingSiemens
    const x = gauss(A, rhs)
    if (!x) { unsolvable = true; return new Array(nets.count).fill(0) }
    return Array.from({ length: nets.count }, (_, i) => (index[i] >= 0 ? x[index[i]] : 0))
  }

  const volt = (v, a, b) => v[a] - v[b]
  const ledAmps = (e, v) => (e.on ? (volt(v, e.a, e.b) - MODEL.ledForwardVolts) / MODEL.ledDynamicOhms : volt(v, e.a, e.b) * MODEL.openSiemens)

  // ---- solve, let LEDs settle, burn out what is overloaded, repeat ------------------------------------------------------
  let list = elements()
  for (let round = 0; round < 8; round++) {
    // LED states: change the worst one at a time (several at once can swing back and forth)
    for (let i = 0; i < 12; i++) {
      list = elements()
      voltages = solveLinear(list)
      let worst = null
      let worstSize = 1e-9
      for (const e of list) {
        if (e.k !== 'led') continue
        const v = volt(voltages, e.a, e.b)
        const wrong = e.on ? -ledAmps(e, voltages) : v - MODEL.ledForwardVolts
        if (wrong > worstSize) { worst = e; worstSize = wrong }
      }
      if (!worst) break
      ledOn.set(worst.id, !worst.on)
    }
    list = elements()
    voltages = solveLinear(list)
    let newlyBurned = 0
    for (const e of list) {
      const p = byId.get(e.id)
      if (burned.has(p.id)) continue
      let amps = 0
      let limit = Infinity
      if (e.k === 'led') { amps = Math.abs(ledAmps(e, voltages)); limit = MODEL.ledMaxMa / 1000 }
      else if (p.type === 'bulb') { amps = Math.abs(volt(voltages, e.a, e.b) * e.g); limit = MODEL.bulbBurnMa / 1000 }
      else if (p.type === 'fuse') { amps = Math.abs(volt(voltages, e.a, e.b) * e.g); limit = MODEL.fuseBlowMa / 1000 }
      if (amps > limit) { burned.set(p.id, amps); newlyBurned++ }
    }
    if (!newlyBurned) break
    if (round === 7) break
  }
  list = elements()
  voltages = solveLinear(list)
  voltages = voltages.map(finite)

  // ---- results per part -------------------------------------------------------------------------------------------------
  const byElement = new Map(list.map((e) => [e.id, e]))
  let short = false
  const shortBatteries = []
  const result = { parts: {}, order: parts.map((p) => p.id), burned: [...burned.keys()], short: false, shortBatteries, unsolvable, batteries: [], totalMa: 0 }
  for (const p of parts) {
    const e = byElement.get(p.id)
    const va = voltages[e.a]
    const vb = voltages[e.b]
    let amps = 0 // through the part, from its first terminal to its second
    if (e.k === 'source') {
      const g = 1 / MODEL.batteryInternalOhms
      amps = -(p.volts - (va - vb)) * g // negative while the battery is giving current to the circuit
    } else if (e.k === 'led') {
      amps = ledAmps(e, voltages)
      if (options.flip?.has(p.id)) amps = -amps
    } else amps = (va - vb) * e.g
    amps = finite(amps)
    const peak = burned.get(p.id)
    const out = { id: p.id, type: p.type, name: partName(p), volts: finite(va - vb), amps, mA: Math.abs(amps) * 1000, state: 'ok' }
    if (p.type === 'battery') {
      const given = -amps
      out.givenAmps = given
      out.emf = p.volts
      result.batteries.push(p.id)
      if (given > p.volts / (2 * MODEL.batteryInternalOhms)) { short = true; shortBatteries.push(p.id) }
      out.state = Math.abs(given) < 1e-7 ? 'idle' : 'ok'
    } else if (p.type === 'led') {
      const mA = out.mA
      out.on = ledOn.get(p.id) === true && !peak
      out.brightness = peak ? 0 : clamp(mA / MODEL.ledBrightMa, 0, 1)
      out.state = peak ? 'burned' : mA < MODEL.ledLitMa ? 'off' : mA < MODEL.ledBrightMa ? 'lit' : 'bright'
      if (peak) out.peakMa = peak * 1000
    } else if (p.type === 'bulb') {
      const mA = out.mA
      out.brightness = peak ? 0 : clamp(mA / MODEL.bulbRatedMa, 0, 1)
      out.state = peak ? 'burned' : mA < MODEL.bulbLitMa ? 'off' : mA < MODEL.bulbBrightMa ? 'lit' : 'bright'
      if (peak) out.peakMa = peak * 1000
    } else if (p.type === 'buzzer') {
      out.state = out.mA >= MODEL.buzzerOnMa ? 'on' : 'off'
    } else if (p.type === 'fuse') {
      out.state = peak ? 'blown' : 'ok'
      if (peak) out.peakMa = peak * 1000
    } else if (p.type === 'switch') {
      out.state = isClosed(p) ? 'closed' : 'open'
    } else if (p.type === 'button') {
      out.state = isClosed(p) ? 'pressed' : 'released'
    } else if (p.type === 'sensor') {
      out.light = lightOf(p)
      out.ohms = sensorOhms(out.light)
    }
    result.parts[p.id] = out
  }
  result.short = short
  result.totalMa = result.batteries.reduce((sum, id) => sum + Math.max(0, result.parts[id].givenAmps), 0) * 1000

  if (short) {
    // Cap what is reported: a short circuit would be hundreds of amps in the model, which means nothing to a student.
    const cap = MODEL.shortCapAmps
    for (const id of result.order) {
      const o = result.parts[id]
      if (Math.abs(o.amps) > cap) { o.amps = Math.sign(o.amps) * cap; o.mA = cap * 1000; o.capped = true }
      if (o.givenAmps !== undefined && o.givenAmps > cap) { o.givenAmps = cap; o.capped = true }
    }
    result.totalMa = Math.min(result.totalMa, cap * 1000)
    result.capped = true
  }

  result.explain = options.explain === false ? [] : explain({ parts, result, solve: (extra) => solveCircuit(circuit, inputs, { ...extra, explain: false }), shorted: (p) => net(p, TERMINALS[p.type][0]) === net(p, TERMINALS[p.type][1]) })
  return result
}
