// circuit: the student builds a circuit and it has to behave: light an LED without burning it, sound a buzzer only while a
// button is held, light two bulbs brightly, switch on in the dark... The behaviour is checked in a small TABLE of situations
// (which switches are closed, which buttons pressed, how much light), each with what must be true.
//
//   spec:   { prompt?, parts: { led: 1, resistor: 2, ... }  most of each part in the circuit (placed ones included),
//             fixed?: [part]  parts that are already there and cannot be changed or removed,
//             starter?: { parts, wires }  a circuit to begin with (the student may change it),
//             batteryVolts?, resistorOhms?  the values on offer,
//             states: [ { label, inputs: { switch1: true, light: 0 }, expect: [ ...what must be true... ] } ],
//             rules?: [ { rule: "resistorInSeriesWithLed" | "parallel" | "uses", type?, min? } ] }
//   answer: { parts: [ {id, type, x, y, volts?, ohms?} ], wires: [ {a: "led1.a", b: "r1.1"} ], inputs?: { switch1: false } }
//
// An expectation is one of
//   { part: "led", state: "on", min?: 1, max? }      how many parts of that kind are in that state (on = lit or bright, dim, bright, off, burned, blown)
//   { metric: "ledMa", min?, max? }                   the current of EVERY LED (mA), at least one LED
//   { metric: "totalMa", min?, max? }                 what the battery gives (mA)
// Every situation also has to be free of short circuits and burned-out parts: that is checked without being written down.
//
// The solver is the same in the browser, in verify-lessons and in the marker (circuit/): the answer is data, nothing is executed.
import { analyse } from './circuit/analyse.js'
import { BATTERY_VOLTS, LABELS, PART_TYPES, RESISTOR_OHMS, circuitProblems, compareIds, solveCircuit } from './circuit/index.js'
import { isObject, isText, onlyKeys, result } from './util.js'

export const FIELDS = ['prompt', 'parts', 'fixed', 'starter', 'batteryVolts', 'resistorOhms', 'states', 'rules']
export const RULE_NAMES = ['resistorInSeriesWithLed', 'parallel', 'uses']
const clone = (v) => JSON.parse(JSON.stringify(v))
const STATES = { led: ['on', 'dim', 'bright', 'off', 'burned'], bulb: ['on', 'dim', 'bright', 'off', 'burned'], buzzer: ['on', 'off'], fuse: ['blown', 'ok'], any: ['burned'] }

const optionsOf = (spec) => ({ batteryVolts: spec.batteryVolts ?? BATTERY_VOLTS, resistorOhms: spec.resistorOhms ?? RESISTOR_OHMS })

// ---- answers ----------------------------------------------------------------------------------------------------------
const startCircuit = (spec) => {
  if (isObject(spec.starter)) return clone(spec.starter)
  return { parts: clone(spec.fixed ?? []), wires: [] }
}

/** What the student starts from: the starter circuit, or just the fixed parts. */
export function emptyAnswer(spec) {
  return { ...startCircuit(spec), inputs: {} }
}

/** The circuit without positions or switch settings: what a comparison of two answers is about. */
const signature = (c) => JSON.stringify({
  parts: [...(c?.parts ?? [])].sort((a, b) => compareIds(a.id, b.id)).map((p) => [p.id, p.type, p.volts ?? null, p.ohms ?? null]),
  wires: (c?.wires ?? []).map((w) => [w.a, w.b].sort().join('|')).sort(),
})

export function hasAnswer(spec, answer) {
  if (!isObject(answer) || !Array.isArray(answer.parts) || !Array.isArray(answer.wires)) return false
  return signature(answer) !== signature(startCircuit(spec))
}

// ---- the table --------------------------------------------------------------------------------------------------------
const countOf = (result_, part, state) => {
  const parts = Object.values(result_.parts).filter((p) => part === 'any' || p.type === part)
  const ok = (p) => (state === 'on' ? ['lit', 'bright', 'on'].includes(p.state) : state === 'dim' ? p.state === 'lit' : p.state === state)
  return parts.filter(ok).length
}
const inRange = (value, e) => (e.min === undefined || value >= e.min) && (e.max === undefined || value <= e.max)

function wording(e) {
  const kind = e.part === 'any' ? 'part' : (LABELS[e.part] ?? e.part)
  if (e.metric === 'ledMa') return `the current of every LED is ${e.min !== undefined && e.max !== undefined ? `between ${e.min} and ${e.max} mA` : e.min !== undefined ? `at least ${e.min} mA` : `at most ${e.max} mA`}`
  if (e.metric === 'totalMa') return `the battery gives ${e.min !== undefined && e.max !== undefined ? `between ${e.min} and ${e.max} mA` : e.min !== undefined ? `at least ${e.min} mA` : `at most ${e.max} mA`}`
  const min = e.min ?? (e.max === undefined ? 1 : undefined)
  if (e.max === 0) return `no ${kind} is ${e.state}`
  if (min !== undefined && e.max !== undefined) return `between ${min} and ${e.max} ${kind}s are ${e.state}`
  const a = /^(LED|[AEIOU])/.test(kind) ? 'an' : 'a'
  return `${min === 1 ? a : `at least ${min}`} ${kind}${min === 1 ? '' : 's'} ${min === 1 ? 'is' : 'are'} ${e.state}`
}

function evaluate(e, solved) {
  if (e.metric === 'ledMa') {
    const leds = Object.values(solved.parts).filter((p) => p.type === 'led')
    return leds.length > 0 && leds.every((p) => inRange(p.state === 'burned' ? p.peakMa : p.mA, e))
  }
  if (e.metric === 'totalMa') return inRange(solved.totalMa, e)
  const n = countOf(solved, e.part, e.state)
  const min = e.min ?? (e.max === undefined ? 1 : 0)
  return n >= min && (e.max === undefined || n <= e.max)
}

function runState(state, circuit) {
  const missing = Object.keys(state.inputs ?? {}).filter((k) => k !== 'light' && !circuit.parts.some((p) => p.id === k))
  const items = []
  if (missing.length) {
    items.push({ ok: false, code: 'missing_part', text: `this situation needs ${missing.join(', ')}, which is not in your circuit`, parts: missing })
    return { label: state.label, ok: false, items }
  }
  const solved = solveCircuit(circuit, state.inputs ?? {}, { explain: false })
  for (const e of state.expect) items.push({ ok: evaluate(e, solved), code: 'expect', text: wording(e), expect: { part: e.part, metric: e.metric, state: e.state, min: e.min, max: e.max } })
  items.push({ ok: !solved.short, code: 'no_short', text: 'there is no short circuit', implicit: true })
  items.push({ ok: solved.burned.length === 0, code: 'none_burned', text: 'nothing burns out', implicit: true, parts: solved.burned })
  return { label: state.label, ok: items.every((i) => i.ok), items, short: solved.short, burned: solved.burned }
}

function runRule(rule, circuit) {
  const a = analyse(circuit)
  const have = (type) => circuit.parts.filter((p) => p.type === type).length
  switch (rule.rule) {
    case 'resistorInSeriesWithLed': return { rule: rule.rule, ok: a.seriesLedResistor, text: 'the circuit has a resistor in series with an LED' }
    case 'parallel': return { rule: rule.rule, type: rule.type, min: rule.min, ok: a.parallel(rule.type) >= rule.min, text: `at least ${rule.min} ${LABELS[rule.type]}${rule.min === 1 ? '' : 's'} are in parallel branches` }
    case 'uses': return { rule: rule.rule, type: rule.type, min: rule.min, ok: have(rule.type) >= (rule.min ?? 1), text: `the circuit uses ${(rule.min ?? 1) === 1 ? 'a' : `at least ${rule.min}`} ${LABELS[rule.type]}${(rule.min ?? 1) === 1 ? '' : 's'}` }
    default: return { rule: rule.rule, ok: false, text: 'unknown rule' }
  }
}

/** What is wrong with the shape of an answer, in words that are safe to show. */
function answerProblems(spec, answer) {
  if (!isObject(answer) || !Array.isArray(answer.parts) || !Array.isArray(answer.wires)) return ['there is no circuit yet']
  const problems = circuitProblems({ parts: answer.parts, wires: answer.wires }, optionsOf(spec))
  if (problems.length) return problems
  for (const f of spec.fixed ?? []) {
    const mine = answer.parts.find((p) => p.id === f.id)
    if (!mine || mine.type !== f.type || (f.volts !== undefined && mine.volts !== f.volts) || (f.ohms !== undefined && mine.ohms !== f.ohms)) return [`the fixed part ${f.id} was changed or removed`]
  }
  for (const type of PART_TYPES) {
    const have = answer.parts.filter((p) => p.type === type).length
    if (have > (spec.parts?.[type] ?? 0)) return [`this task allows at most ${spec.parts?.[type] ?? 0} ${LABELS[type]}${(spec.parts?.[type] ?? 0) === 1 ? '' : 's'}`]
  }
  return []
}

export function check(spec, answer) {
  const problems = answerProblems(spec, answer)
  if (problems.length) return result(false, 0, { stage: 'invalid', problems })
  const circuit = { parts: answer.parts, wires: answer.wires }
  const states = spec.states.map((s) => runState(s, circuit))
  const rules = (spec.rules ?? []).map((r) => runRule(r, circuit))
  const items = [...states.flatMap((s) => s.items), ...rules]
  const good = items.filter((i) => i.ok).length
  return result(items.every((i) => i.ok), good / items.length, { stage: 'ran', states, rules })
}

// ---- what a student's page gets: the parts on offer and the situations to try, never the expected outcomes ------------
export function publicSpec(spec) {
  return {
    prompt: spec.prompt ?? '',
    parts: clone(spec.parts ?? {}),
    fixed: clone(spec.fixed ?? []),
    starter: spec.starter ? clone(spec.starter) : null,
    batteryVolts: clone(spec.batteryVolts ?? BATTERY_VOLTS),
    resistorOhms: clone(spec.resistorOhms ?? RESISTOR_OHMS),
    situations: spec.states.map((s) => ({ label: s.label, inputs: clone(s.inputs ?? {}) })),
  }
}

/** Texts a public spec must not hold: the expected outcomes and the structural rules. (None of them are strings, so a test looks for the expectations' JSON.) */
export const secretTexts = (spec) => [...spec.states.flatMap((s) => s.expect.map((e) => JSON.stringify(e))), ...(spec.rules ?? []).map((r) => JSON.stringify(r))]

// ---- authoring checks -------------------------------------------------------------------------------------------------
export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.prompt !== undefined && !isText(spec.prompt)) problems.push('spec.prompt must be text')
  if (!isObject(spec.parts) || !Object.keys(spec.parts).length) problems.push('spec.parts must say how many of each part there can be')
  else for (const [k, v] of Object.entries(spec.parts)) if (!PART_TYPES.includes(k) || !Number.isInteger(v) || v < 0 || v > 12) problems.push(`spec.parts.${k} must be a whole number from 0 to 12 for a known part`)
  for (const key of ['batteryVolts', 'resistorOhms']) {
    const list = spec[key]
    if (list !== undefined && !(Array.isArray(list) && list.length && list.every((v) => typeof v === 'number' && v > 0))) problems.push(`spec.${key} must be a list of numbers`)
  }
  if (spec.batteryVolts && !spec.batteryVolts.every((v) => BATTERY_VOLTS.includes(v))) problems.push(`spec.batteryVolts can only use ${BATTERY_VOLTS.join(', ')}`)
  if (spec.resistorOhms && !spec.resistorOhms.every((v) => RESISTOR_OHMS.includes(v))) problems.push('spec.resistorOhms has a value that is not a standard value on offer')
  for (const [name, circuit] of [['fixed', spec.fixed === undefined ? { parts: [], wires: [] } : { parts: spec.fixed, wires: [] }], ['starter', spec.starter === undefined ? { parts: [], wires: [] } : spec.starter]]) {
    for (const p of circuitProblems(circuit, optionsOf(spec))) problems.push(`spec.${name}: ${p}`)
  }
  const knownIds = new Set([...(spec.fixed ?? []).map((p) => p.id), ...(spec.starter?.parts ?? []).map((p) => p.id), ...(solution?.parts ?? []).map((p) => p.id)])

  if (!Array.isArray(spec.states) || spec.states.length === 0 || spec.states.length > 8) problems.push('spec.states must be 1 to 8 situations')
  else {
    spec.states.forEach((s, i) => {
      const where = `spec.states[${i}]`
      if (!isObject(s)) return void problems.push(`${where} must be an object`)
      onlyKeys(s, ['label', 'inputs', 'expect'], where, problems)
      if (!isText(s.label) || !s.label.trim()) problems.push(`${where}.label is required`)
      if (s.inputs !== undefined && !isObject(s.inputs)) problems.push(`${where}.inputs must be an object`)
      for (const [k, v] of Object.entries(s.inputs ?? {})) {
        if (k === 'light') { if (!(typeof v === 'number' && v >= 0 && v <= 100)) problems.push(`${where}.inputs.light must be 0 to 100`) }
        else if (!/^(switch|button)\d{1,3}$/.test(k) || typeof v !== 'boolean') problems.push(`${where}.inputs.${k} must be a switch or button id with true or false`)
        else if (!knownIds.has(k)) problems.push(`${where}.inputs.${k}: no such part in the circuit`)
      }
      if (!Array.isArray(s.expect) || s.expect.length === 0) return void problems.push(`${where}.expect must list what has to be true`)
      s.expect.forEach((e, j) => {
        const w = `${where}.expect[${j}]`
        if (!isObject(e)) return void problems.push(`${w} must be an object`)
        onlyKeys(e, ['part', 'state', 'min', 'max', 'metric'], w, problems)
        for (const k of ['min', 'max']) if (e[k] !== undefined && !(typeof e[k] === 'number' && e[k] >= 0)) problems.push(`${w}.${k} must be a number`)
        if (e.metric !== undefined) {
          if (!['ledMa', 'totalMa'].includes(e.metric)) problems.push(`${w}.metric must be ledMa or totalMa`)
          if (e.min === undefined && e.max === undefined) problems.push(`${w} needs min or max`)
        } else if (!STATES[e.part]?.includes(e.state)) problems.push(`${w}: part ${JSON.stringify(e.part)} cannot be "${e.state}" (known: ${Object.entries(STATES).map(([k, v]) => `${k}: ${v.join('/')}`).join('; ')})`)
      })
    })
  }
  if (spec.rules !== undefined) {
    if (!Array.isArray(spec.rules)) problems.push('spec.rules must be a list')
    else spec.rules.forEach((r, i) => {
      if (!isObject(r) || !RULE_NAMES.includes(r.rule)) return void problems.push(`spec.rules[${i}].rule must be one of ${RULE_NAMES.join(', ')}`)
      onlyKeys(r, ['rule', 'type', 'min'], `spec.rules[${i}]`, problems)
      if (r.rule !== 'resistorInSeriesWithLed' && !PART_TYPES.includes(r.type)) problems.push(`spec.rules[${i}].type must be a part`)
      if (r.rule === 'parallel' && !(Number.isInteger(r.min) && r.min >= 2)) problems.push(`spec.rules[${i}].min must be 2 or more`)
    })
  }
  if (!isObject(solution) || !Array.isArray(solution.parts) || !Array.isArray(solution.wires)) problems.push('the solution must be a circuit { parts, wires }')
  else if (!problems.length) for (const p of answerProblems(spec, solution)) problems.push(`the solution: ${p}`)
  return problems
}
