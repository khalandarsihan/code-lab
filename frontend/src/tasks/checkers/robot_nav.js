// robot_nav: the student writes a program (blocks or Python-like text) for a robot that drives in a continuous 2D world with
// sensors (distance, line, bumper, light, compass), and the robot has to do what the goal rules say, on the world shown AND on
// hidden worlds the student never sees (the program must work in general, not just here).
//
//   spec:   { prompt?, world, hiddenWorlds?: [world], allowedBlocks?: [...], mode?: "blocks"|"text"|"both",
//             starter?: { mode?, blocks?, text? }, graph?: [series], rules: { ... }, challenge?: { ... } }
//   answer: { mode: "blocks", blocks: <Blockly JSON> }  or  { mode: "text", text: "..." }   (metrics are worked out again here)
//
//   rules (all optional, but at least one goal rule is needed; the ones marked * must hold in EVERY world, hidden ones too):
//     reachGoal *            the robot reaches a goal zone            finishWithin *   seconds: the run ends (goal or program end) in time
//     maxLineError *         mean distance from the line, cm          maxLineErrorPeak *   the worst distance from the line, cm
//     noCollisions *         no bump at all                           maxCollisions *   at most n bumps
//     maxCommandChanges *    the wheel commands change at most n times (a steady controller changes them rarely, on/off chatters)
//     stopGap *              { min?, max } cm between the robot's front and the wall ahead when the run ends
//     endInZone *            the id of the zone the robot must end in finalHeading *   { deg, tol }  compass heading at the end
//     minDistance * / maxDistance *   cm travelled                    programEnds *    the program finishes by itself
//     lampRule *             { dark, bright, delay }  the lamp (>= 50) is on whenever the light has been below `dark` for `delay` s,
//                            and off (<= 10) whenever it has been above `bright` for `delay` s
//     maxBlocks, mustUseLoop, mustUseConditional, mustUseFunction, mustUseProportional, mustUseSensors: [names]    about the program
//
// The same function runs in the browser (local demo), in `npm run verify-lessons` and in the marker. The program is compiled to
// a safe AST and simulated (nav/), so no student code is ever executed.
import { BLOCK_NAMES, SENSES, blocksUsed, countStatements, usesConditional, usesFunction, usesLoop, usesProportional, usesSense } from './nav/ast.js'
import { programToBlocks } from './nav/blocksOut.js'
import { compileAnswer } from './nav/index.js'
import { runProgram } from './nav/engine.js'
import { printProgram } from './nav/print.js'
import { parseText } from './nav/parse.js'
import { emptyBlocks } from './nav/ast.js'
import { normalizeNavWorld, validateNavWorld } from './nav/world.js'
import { challengeDetails, challengeProblems, publicChallenge, validateChallenge } from './challenge.js'
import { isObject, isText, onlyKeys, result } from './util.js'

export const FIELDS = ['prompt', 'world', 'hiddenWorlds', 'allowedBlocks', 'mode', 'starter', 'rules', 'graph', 'challenge']
export const MODES = ['blocks', 'text', 'both']
export const MAX_HIDDEN = 5
export const FLAG_RULES = ['reachGoal', 'noCollisions', 'programEnds', 'mustUseLoop', 'mustUseConditional', 'mustUseFunction', 'mustUseProportional']
export const NUMBER_RULES = ['finishWithin', 'maxLineError', 'maxLineErrorPeak', 'maxCollisions', 'maxCommandChanges', 'minDistance', 'maxDistance', 'maxBlocks']
export const OBJECT_RULES = ['stopGap', 'endInZone', 'finalHeading', 'lampRule', 'mustUseSensors']
const WORLD_RULES = ['reachGoal', 'noCollisions', 'programEnds', 'finishWithin', 'maxLineError', 'maxLineErrorPeak', 'maxCollisions', 'maxCommandChanges', 'minDistance', 'maxDistance', 'stopGap', 'endInZone', 'finalHeading', 'lampRule']
const RULE_ORDER = [...FLAG_RULES, ...NUMBER_RULES, ...OBJECT_RULES]
export const GRAPH_SERIES = ['distance', 'distance_left', 'distance_right', 'line_left', 'line_center', 'line_right', 'light', 'bumper', 'vl', 'vr', 'cl', 'cr', 'heading']
const clone = (v) => JSON.parse(JSON.stringify(v))
const round = (v, d = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v)

// ---- answers --------------------------------------------------------------------------------------------------------
const startMode = (spec) => (spec.starter?.mode ?? (spec.mode === 'text' ? 'text' : 'blocks'))

/** Moves a program between "blocks" and "text" (null when blocks cannot show it, e.g. a loop counter variable). */
export function convertAnswer(answer, mode) {
  if (!isObject(answer)) return null
  if (answer.mode === mode) return answer
  if (mode === 'text') {
    const compiled = compileAnswer(answer)
    return compiled.errors.length ? null : { mode: 'text', text: printProgram(compiled.program) }
  }
  const parsed = parseText(isText(answer.text) ? answer.text : '')
  if (parsed.errors.length) return null
  const blocks = programToBlocks(parsed.program)
  return blocks ? { mode: 'blocks', blocks } : null
}

/** What the student starts from. A text starter on a blocks task is shown as blocks. */
export function emptyAnswer(spec) {
  const starter = spec.starter ?? {}
  const mode = startMode(spec)
  if (mode === 'text') return { mode: 'text', text: isText(starter.text) ? starter.text : '' }
  if (isObject(starter.blocks)) return { mode: 'blocks', blocks: clone(starter.blocks) }
  if (isText(starter.text) && starter.text.trim()) {
    const converted = convertAnswer({ mode: 'text', text: starter.text }, 'blocks')
    if (converted) return converted
    return { mode: 'text', text: starter.text }
  }
  return { mode: 'blocks', blocks: emptyBlocks() }
}

const asText = (answer) => {
  const { program, errors } = compileAnswer(answer)
  return errors.length ? null : printProgram(program)
}

/** True when the student has written something of their own: a program that differs from the one the task started with. */
export function hasAnswer(spec, answer) {
  if (!isObject(answer) || (answer.mode !== 'blocks' && answer.mode !== 'text')) return false
  if (answer.mode === 'text' && !(isText(answer.text) && answer.text.trim() !== '')) return false
  const mine = asText(answer)
  const start = emptyAnswer(spec)
  const theirs = asText(start)
  if (mine === null || theirs === null) return JSON.stringify(answer) !== JSON.stringify(start)
  return mine !== theirs && mine.trim() !== '# no commands yet'
}

/** The canonical solution in the form this task's page holds (a blocks task shows it as blocks). */
export function solutionForPage(spec, solution) {
  const mode = (spec.mode ?? 'blocks') === 'text' ? 'text' : 'blocks'
  return convertAnswer(solution, mode) ?? solution
}

// ---- judging one run ------------------------------------------------------------------------------------------------
const headingGap = (a, b) => {
  const d = Math.abs(((a - b) % 360 + 360) % 360)
  return d > 180 ? 360 - d : d
}
const ENDED_WELL = ['finished', 'reached_goal', 'timeout', 'stuck', 'crashed', 'out_of_ring']

/** The lamp rule, from the frames: is the lamp right whenever the light has been dark (or bright) for `delay` seconds? */
function lampVerdict(rule, frames) {
  const need = Math.max(1, Math.round(rule.delay / 0.04))
  let darkRun = 0
  let brightRun = 0
  let checkedDark = 0
  let checkedBright = 0
  for (const f of frames) {
    const light = f.s.light
    if (light === undefined) return { ok: false, actual: null }
    darkRun = light < rule.dark ? darkRun + 1 : 0
    brightRun = light > rule.bright ? brightRun + 1 : 0
    if (darkRun > need) { checkedDark++; if (f.lamp < 50) return { ok: false, actual: round(f.t, 1) } }
    if (brightRun > need) { checkedBright++; if (f.lamp > 10) return { ok: false, actual: round(f.t, 1) } }
  }
  return { ok: checkedDark > 0 && checkedBright > 0, actual: null }
}

/** One world's verdicts: { rule: { ok, actual?, slack? } }. `slack` is how far inside the limit the run is (for authoring). */
export function judgeWorld(rules, run) {
  const { outcome: o, metrics: m } = run
  const marks = {}
  const ran = o.end !== 'error' && o.end !== 'infinite_loop'
  const put = (rule, ok, actual, slack) => { marks[rule] = { ok: Boolean(ok), actual, slack } }
  const upTo = (rule, actual, limit) => put(rule, ran && actual <= limit, actual, limit === 0 ? 1 : (limit - actual) / Math.abs(limit))
  const time = o.goalAt ?? m.time
  const moved = m.distance > 5
  if (rules.reachGoal) put('reachGoal', ran && o.reachedGoal, o.reachedGoal ? round(o.goalAt, 2) : null)
  if (rules.finishWithin !== undefined) put('finishWithin', ran && (o.end === 'finished' || o.end === 'reached_goal') && time <= rules.finishWithin, round(time, 2), (rules.finishWithin - time) / rules.finishWithin)
  if (rules.maxLineError !== undefined) put('maxLineError', ran && moved && m.lineErrorMean <= rules.maxLineError, round(m.lineErrorMean), (rules.maxLineError - m.lineErrorMean) / rules.maxLineError)
  if (rules.maxLineErrorPeak !== undefined) put('maxLineErrorPeak', ran && moved && m.lineErrorMax <= rules.maxLineErrorPeak, round(m.lineErrorMax), (rules.maxLineErrorPeak - m.lineErrorMax) / rules.maxLineErrorPeak)
  if (rules.noCollisions) put('noCollisions', ran && m.collisions === 0, m.collisions)
  if (rules.maxCollisions !== undefined) put('maxCollisions', ran && m.collisions <= rules.maxCollisions, m.collisions)
  if (rules.maxCommandChanges !== undefined) upTo('maxCommandChanges', m.commandChanges, rules.maxCommandChanges)
  if (rules.programEnds) put('programEnds', o.end === 'finished' || o.end === 'reached_goal', o.end)
  if (rules.minDistance !== undefined) put('minDistance', ran && m.distance >= rules.minDistance, round(m.distance, 1), (m.distance - rules.minDistance) / rules.minDistance)
  if (rules.maxDistance !== undefined) upTo('maxDistance', round(m.distance, 1), rules.maxDistance)
  if (rules.stopGap) {
    const { min = 0, max } = rules.stopGap
    const gap = o.frontGap
    put('stopGap', ran && ENDED_WELL.includes(o.end) && gap >= min && gap <= max, round(gap, 1), Math.min(gap - min, max - gap) / Math.max(1, max - min))
  }
  if (rules.endInZone) put('endInZone', ran && o.zones.includes(rules.endInZone), o.zones.join(','))
  if (rules.finalHeading) {
    const gap = headingGap(o.finalPose.heading, rules.finalHeading.deg)
    put('finalHeading', ran && gap <= rules.finalHeading.tol, round(o.finalPose.heading, 1), (rules.finalHeading.tol - gap) / rules.finalHeading.tol)
  }
  if (rules.lampRule) {
    const v = lampVerdict(rules.lampRule, run.frames)
    put('lampRule', ran && v.ok, v.actual)
  }
  return marks
}

const needsFrames = (rules) => Boolean(rules.lampRule)

/** Runs a compiled program on every world of a task. Returns [{ index, run, marks }]. */
export function runAll(spec, program) {
  const rules = spec.rules ?? {}
  const worlds = [spec.world, ...(spec.hiddenWorlds ?? [])]
  return worlds.map((w, index) => {
    const run = runProgram(program, w, { record: needsFrames(rules) })
    return { index, run, marks: judgeWorld(rules, run) }
  })
}

export function check(spec, answer) {
  const rules = spec.rules ?? {}
  const compiled = compileAnswer(answer)
  if (compiled.errors.length) {
    return result(false, 0, { stage: 'invalid', errors: compiled.errors.slice(0, 5), warnings: compiled.warnings ?? [] })
  }
  const { program } = compiled
  const details = { stage: 'ran', errors: [], warnings: compiled.warnings ?? [], notAllowed: [], worlds: [], rules: [] }

  // Only the blocks the task offers (a text program is held to the same list).
  if (Array.isArray(spec.allowedBlocks) && spec.allowedBlocks.length) {
    const allowed = new Set(spec.allowedBlocks.map((e) => (typeof e === 'string' ? e : e?.block)))
    for (const name of blocksUsed(program)) if (!allowed.has(name) && name !== 'number') details.notAllowed.push(name)
  }

  const perWorld = runAll(spec, program)
  perWorld.forEach(({ index, run, marks }) => {
    const { outcome: o, metrics: m } = run
    const entry = { hidden: index > 0, passed: Object.values(marks).every((x) => x.ok), end: o.end, code: o.code, reachedGoal: o.reachedGoal }
    if (index === 0) {
      // The student's own world: where it went wrong is fine to say. (Hidden worlds only say HOW it failed, never where.)
      entry.message = o.message
      entry.failure = o.failure
      entry.finalPose = o.finalPose
      entry.stmt = o.stmt
      entry.notes = o.notes
      entry.metrics = { time: round(m.time), distance: round(m.distance, 1), lineErrorMean: round(m.lineErrorMean), lineErrorMax: round(m.lineErrorMax), collisions: m.collisions, sensorReads: m.sensorReads, frontGap: round(o.frontGap, 1), goalAt: o.goalAt === null ? null : round(o.goalAt) }
    }
    details.worlds.push(entry)
  })

  const first = perWorld[0].run
  const programMarks = {}
  if (rules.maxBlocks !== undefined) programMarks.maxBlocks = countStatements(program) <= rules.maxBlocks
  if (rules.mustUseLoop) programMarks.mustUseLoop = usesLoop(program)
  if (rules.mustUseConditional) programMarks.mustUseConditional = usesConditional(program)
  if (rules.mustUseFunction) programMarks.mustUseFunction = usesFunction(program)
  if (rules.mustUseProportional) programMarks.mustUseProportional = usesProportional(program)
  if (rules.mustUseSensors) programMarks.mustUseSensors = rules.mustUseSensors.every((s) => usesSense(program, [s]))

  let total = 0
  let good = 0
  for (const rule of RULE_ORDER) {
    if (rules[rule] === undefined || rules[rule] === false) continue
    const isWorldRule = WORLD_RULES.includes(rule)
    const oks = isWorldRule ? perWorld.map((p) => p.marks[rule]?.ok === true) : [programMarks[rule] === true]
    const entry = { rule, ok: oks.every(Boolean), hiddenFailed: isWorldRule ? oks.slice(1).filter((o) => !o).length : 0, visibleOk: oks[0] }
    if (isWorldRule) entry.actual = perWorld[0].marks[rule]?.actual ?? null
    details.rules.push(entry)
    total += oks.length
    good += oks.filter(Boolean).length
  }
  if (details.notAllowed.length) total += 1 // using a block the task does not offer counts as one failed check
  details.metrics = { time: round(first.metrics.time), distance: round(first.metrics.distance, 1), lineErrorMean: round(first.metrics.lineErrorMean), lineErrorMax: round(first.metrics.lineErrorMax), collisions: first.metrics.collisions, blocks: countStatements(program), sensorReads: first.metrics.sensorReads, commandChanges: first.metrics.commandChanges, goalAt: first.outcome.goalAt === null ? null : round(first.outcome.goalAt) }
  let passed = details.rules.every((r) => r.ok) && details.notAllowed.length === 0
  if (spec.challenge) {
    // A challenge: the goal rules are met AND the measure reaches at least Bronze (the pass mark).
    const c = challengeDetails(spec.challenge, details.metrics[spec.challenge.metric], passed)
    details.challenge = c
    total += 1
    if (passed && c.stars >= 1) good += 1
    passed = passed && c.stars >= 1
  }
  return result(passed, total === 0 ? (passed ? 1 : 0) : good / total, details)
}

// ---- what a student's page gets -------------------------------------------------------------------------------------
/** The world a student sees, the blocks on offer, the starter and the goal rules (their checklist). No hidden worlds, no solution. */
export function publicSpec(spec) {
  return {
    prompt: spec.prompt ?? '',
    world: clone(spec.world),
    allowedBlocks: clone(spec.allowedBlocks ?? []),
    mode: spec.mode ?? 'blocks',
    starter: clone(spec.starter ?? {}),
    graph: clone(spec.graph ?? []),
    rules: clone(spec.rules ?? {}),
    hiddenCount: (spec.hiddenWorlds ?? []).length,
    ...(spec.challenge ? { challenge: publicChallenge(spec.challenge) } : {}),
  }
}

// ---- authoring checks -----------------------------------------------------------------------------------------------
const NUMBER_RANGES = { finishWithin: [1, 120], maxLineError: [0.1, 50], maxLineErrorPeak: [0.1, 100], maxCollisions: [0, 20], maxCommandChanges: [0, 100000], minDistance: [1, 3000], maxDistance: [1, 5000], maxBlocks: [1, 200] }

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.prompt !== undefined && !isText(spec.prompt)) problems.push('spec.prompt must be text')
  if (spec.mode !== undefined && !MODES.includes(spec.mode)) problems.push(`spec.mode must be one of ${MODES.join(', ')}`)
  if (spec.challenge !== undefined) problems.push(...validateChallenge(spec.challenge, 'robot_nav'))
  if (spec.graph !== undefined && !(Array.isArray(spec.graph) && spec.graph.length <= 6 && spec.graph.every((g) => GRAPH_SERIES.includes(g)))) problems.push(`spec.graph must list up to 6 of ${GRAPH_SERIES.join(', ')}`)

  const worlds = [spec.world, ...(Array.isArray(spec.hiddenWorlds) ? spec.hiddenWorlds : [])]
  if (spec.hiddenWorlds !== undefined && (!Array.isArray(spec.hiddenWorlds) || spec.hiddenWorlds.length > MAX_HIDDEN)) problems.push(`spec.hiddenWorlds must be a list of at most ${MAX_HIDDEN} worlds`)
  worlds.forEach((w, i) => {
    for (const p of validateNavWorld(w)) problems.push(`${i === 0 ? 'spec.world' : `spec.hiddenWorlds[${i - 1}]`}: ${p}`)
  })

  if (spec.allowedBlocks !== undefined) {
    if (!Array.isArray(spec.allowedBlocks)) problems.push('spec.allowedBlocks must be a list')
    else {
      for (const e of spec.allowedBlocks) {
        const name = typeof e === 'string' ? e : isObject(e) ? e.block : null
        if (!BLOCK_NAMES.includes(name)) problems.push(`spec.allowedBlocks: unknown block ${JSON.stringify(e)} (known: ${BLOCK_NAMES.join(', ')})`)
      }
    }
  }

  const rules = spec.rules
  if (!isObject(rules)) problems.push('spec.rules is required (an object of goal rules)')
  else {
    onlyKeys(rules, RULE_ORDER, 'spec.rules', problems)
    for (const r of FLAG_RULES) if (rules[r] !== undefined && typeof rules[r] !== 'boolean') problems.push(`spec.rules.${r} must be true or false`)
    for (const r of NUMBER_RULES) {
      const [lo, hi] = NUMBER_RANGES[r]
      if (rules[r] !== undefined && !(typeof rules[r] === 'number' && Number.isFinite(rules[r]) && rules[r] >= lo && rules[r] <= hi)) problems.push(`spec.rules.${r} must be a number from ${lo} to ${hi}`)
    }
    if (rules.stopGap !== undefined && !(isObject(rules.stopGap) && typeof rules.stopGap.max === 'number' && (rules.stopGap.min === undefined || (typeof rules.stopGap.min === 'number' && rules.stopGap.min <= rules.stopGap.max)))) problems.push('spec.rules.stopGap must be { min?, max } in cm')
    if (rules.endInZone !== undefined && typeof rules.endInZone !== 'string') problems.push('spec.rules.endInZone must be a zone id')
    if (rules.finalHeading !== undefined && !(isObject(rules.finalHeading) && Number.isFinite(rules.finalHeading.deg) && Number.isFinite(rules.finalHeading.tol) && rules.finalHeading.tol > 0)) problems.push('spec.rules.finalHeading must be { deg, tol }')
    if (rules.lampRule !== undefined && !(isObject(rules.lampRule) && ['dark', 'bright', 'delay'].every((k) => Number.isFinite(rules.lampRule[k])) && rules.lampRule.dark < rules.lampRule.bright)) problems.push('spec.rules.lampRule must be { dark, bright, delay } with dark < bright')
    if (rules.mustUseSensors !== undefined && !(Array.isArray(rules.mustUseSensors) && rules.mustUseSensors.every((s) => SENSES.includes(s)))) problems.push(`spec.rules.mustUseSensors must list readings (${SENSES.join(', ')})`)
    const goalRules = ['reachGoal', 'noCollisions', 'programEnds', 'finishWithin', 'maxLineError', 'maxLineErrorPeak', 'maxCollisions', 'maxCommandChanges', 'minDistance', 'maxDistance', 'stopGap', 'endInZone', 'finalHeading', 'lampRule']
    if (!goalRules.some((r) => rules[r] !== undefined && rules[r] !== false)) problems.push('spec.rules needs at least one goal rule about the robot (not only about the program)')
    for (const [i, w] of worlds.entries()) {
      let world
      try { world = normalizeNavWorld(w) } catch { continue }
      const where = i === 0 ? 'spec.world' : `spec.hiddenWorlds[${i - 1}]`
      if (rules.reachGoal && !world.zones.some((z) => z.kind === 'goal')) problems.push(`${where}: reachGoal needs a zone of kind "goal"`)
      if ((rules.maxLineError !== undefined || rules.maxLineErrorPeak !== undefined) && world.lines.length === 0) problems.push(`${where}: a line error rule needs a painted line`)
      if (rules.endInZone && !world.zones.some((z) => z.id === rules.endInZone)) problems.push(`${where}: no zone with the id "${rules.endInZone}"`)
      if (rules.lampRule && !world.robot.sensors.light) problems.push(`${where}: lampRule needs a robot with a light sensor`)
      if (rules.lampRule && !world.light) problems.push(`${where}: lampRule needs a light field in the world`)
    }
  }

  const starter = spec.starter
  if (starter !== undefined) {
    if (!isObject(starter)) problems.push('spec.starter must be an object')
    else {
      onlyKeys(starter, ['mode', 'blocks', 'text'], 'spec.starter', problems)
      if (starter.mode !== undefined && starter.mode !== 'blocks' && starter.mode !== 'text') problems.push('spec.starter.mode must be "blocks" or "text"')
      if (starter.text !== undefined && !isText(starter.text)) problems.push('spec.starter.text must be text')
      if (starter.mode === 'text' && spec.mode === 'blocks') problems.push('a "blocks" task cannot start in text mode')
    }
  }

  // The canonical solution: an answer object that the task's mode can hold.
  if (!isObject(solution) || (solution.mode !== 'blocks' && solution.mode !== 'text')) problems.push('the solution must be { mode: "blocks", blocks } or { mode: "text", text }')
  else if ((spec.mode ?? 'blocks') === 'blocks' && solution.mode === 'text' && !convertAnswer(solution, 'blocks')) problems.push('the solution cannot be shown as blocks (it uses something only text can say)')
  else if ((spec.mode ?? 'blocks') === 'text' && solution.mode === 'blocks') problems.push('a "text" task needs a text solution')

  if (problems.length === 0) problems.push(...marginProblems(spec, solution))
  if (problems.length === 0 && spec.challenge) problems.push(...challengeProblems(spec.challenge, check(spec, solution).details))
  return problems
}

// ---- margins: results must not hang on a hair ------------------------------------------------------------------------
/** Re-runs the canonical solution with a nudged start and looks at how far inside each limit it is. */
function marginProblems(spec, solution) {
  const compiled = compileAnswer(solution)
  if (compiled.errors.length) return [`the solution does not compile: ${compiled.errors[0].message}`]
  const problems = []
  const rules = spec.rules
  const worlds = [spec.world, ...(spec.hiddenWorlds ?? [])]
  const where = (i) => (i === 0 ? 'the world' : `hidden world ${i}`)
  const base = runAll(spec, compiled.program)
  base.forEach(({ marks }, i) => {
    for (const [rule, v] of Object.entries(marks)) {
      if (!v.ok) problems.push(`${where(i)}: the solution does not meet "${rule}"`)
      else if (v.slack !== undefined && v.slack < 0.04) problems.push(`${where(i)}: the solution only just meets "${rule}" (measured ${v.actual}); loosen the limit or make the world easier so results are not borderline`)
    }
  })
  if (problems.length) return problems
  const nudges = [[0.5, 0, 0], [-0.5, 0, 0], [0, 0.5, 0], [0, -0.5, 0], [0, 0, 1], [0, 0, -1]]
  for (const [i, w] of worlds.entries()) {
    for (const [dx, dy, dh] of nudges) {
      const moved = { ...w, start: { ...w.start, x: w.start.x + dx, y: w.start.y + dy, heading: (w.start.heading ?? 0) + dh } }
      const run = runProgram(compiled.program, moved, { record: needsFrames(rules) })
      const marks = judgeWorld(rules, run)
      const failed = Object.entries(marks).filter(([, v]) => !v.ok).map(([k]) => k)
      if (failed.length) {
        problems.push(`${where(i)}: the solution stops passing ("${failed[0]}") when the start moves by ${dx || dy ? `${dx || dy} cm` : `${dh} degree`}; the task is too fragile (widen the limits or make the solution steadier)`)
        break
      }
    }
  }
  return problems
}
