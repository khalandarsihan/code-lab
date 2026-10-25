// robot_grid: the student writes a program for a robot (as blocks or as Python-like text) and the robot has to do what the goal
// rules say, on the world shown AND on hidden worlds the student never sees (the program must work in general, not just here).
//
//   spec:   { prompt?, world, hiddenWorlds?: [world], allowedBlocks?: [...], mode?: "blocks"|"text"|"both",
//             starter?: { mode?, blocks?, text? }, rules: { reachGoal?, collectAll?, deliverAll?, maxSteps?, maxBlocks?,
//             mustUseLoop?, mustUseConditional?, mustUseFunction?, avoidWalls? }, leaderboard? }
//   answer: { mode: "blocks", blocks: <Blockly JSON> }  or  { mode: "text", text: "..." }   (metrics are worked out again here)
//
// The same function runs in the browser (local demo), in `npm run verify-lessons` and in the marker. The program is compiled
// to a safe AST and simulated (robot/), so no student code is ever executed.
import { BLOCK_NAMES, blocksUsed, countStatements, emptyBlocks, usesConditional, usesFunction, usesLoop } from './robot/ast.js'
import { programToBlocks } from './robot/blocksOut.js'
import { compileAnswer } from './robot/index.js'
import { runProgram } from './robot/engine.js'
import { printProgram } from './robot/print.js'
import { parseText } from './robot/parse.js'
import { normalizeWorld, validateWorld } from './robot/world.js'
import { challengeDetails, challengeProblems, publicChallenge, validateChallenge } from './challenge.js'
import { isObject, isText, onlyKeys, result } from './util.js'

export const FIELDS = ['prompt', 'world', 'hiddenWorlds', 'allowedBlocks', 'mode', 'starter', 'rules', 'leaderboard', 'challenge']
export const MODES = ['blocks', 'text', 'both']
export const FLAG_RULES = ['reachGoal', 'collectAll', 'deliverAll', 'avoidWalls', 'mustUseLoop', 'mustUseConditional', 'mustUseFunction']
export const NUMBER_RULES = ['maxSteps', 'maxBlocks']
export const MAX_HIDDEN = 5
const WORLD_RULES = ['reachGoal', 'collectAll', 'deliverAll', 'avoidWalls', 'maxSteps']
const clone = (v) => JSON.parse(JSON.stringify(v))

// ---- answers --------------------------------------------------------------------------------------------------------
const startMode = (spec) => (spec.starter?.mode ?? (spec.mode === 'text' ? 'text' : 'blocks'))

/** Moves a program between "blocks" and "text" (null when blocks cannot show it, e.g. a loop counter or a variable step). */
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

/** The program as text, for comparing two answers; null when it does not compile. */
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

// ---- checking -------------------------------------------------------------------------------------------------------
function judgeWorld(rules, run) {
  const { outcome, metrics } = run
  const ranOk = outcome.end === 'finished' || (outcome.end === 'crashed' && rules.avoidWalls !== true)
  const marks = {}
  if (rules.reachGoal) marks.reachGoal = ranOk && outcome.atGoal
  if (rules.collectAll) marks.collectAll = ranOk && outcome.collectedAll
  if (rules.deliverAll) marks.deliverAll = ranOk && outcome.deliveredAll
  if (rules.avoidWalls) marks.avoidWalls = outcome.end !== 'crashed'
  if (rules.maxSteps !== undefined) marks.maxSteps = outcome.end !== 'out_of_steps' && metrics.steps <= rules.maxSteps
  return marks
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

  const worlds = [spec.world, ...(spec.hiddenWorlds ?? [])]
  const perWorld = worlds.map((w, index) => {
    const run = runProgram(program, w)
    return { index, run, marks: judgeWorld(rules, run) }
  })
  perWorld.forEach(({ index, run, marks }) => {
    const entry = { hidden: index > 0, passed: Object.values(marks).every(Boolean), end: run.outcome.end, code: run.outcome.code, steps: run.metrics.steps, atGoal: run.outcome.atGoal, collectedAll: run.outcome.collectedAll, deliveredAll: run.outcome.deliveredAll }
    if (index === 0) {
      // The student's own world: where it went wrong is fine to say. (Hidden worlds only say HOW it failed, never where.)
      entry.crash = run.outcome.crash
      entry.itemsPickedUp = run.outcome.itemsPickedUp
      entry.itemsTotal = run.outcome.itemsTotal
      entry.position = run.outcome.position
      entry.message = run.outcome.message
      entry.notes = run.outcome.notes.slice(0, 5)
    }
    details.worlds.push(entry)
  })

  const first = perWorld[0].run
  const programMarks = {}
  if (rules.maxBlocks !== undefined) programMarks.maxBlocks = countStatements(program) <= rules.maxBlocks
  if (rules.mustUseLoop) programMarks.mustUseLoop = usesLoop(program)
  if (rules.mustUseConditional) programMarks.mustUseConditional = usesConditional(program)
  if (rules.mustUseFunction) programMarks.mustUseFunction = usesFunction(program)

  let total = 0
  let good = 0
  for (const rule of [...FLAG_RULES, ...NUMBER_RULES]) {
    if (rules[rule] === undefined || rules[rule] === false) continue
    const isWorldRule = WORLD_RULES.includes(rule)
    const oks = isWorldRule ? perWorld.map((p) => p.marks[rule] === true) : [programMarks[rule] === true]
    details.rules.push({ rule, ok: oks.every(Boolean), hiddenFailed: isWorldRule ? oks.slice(1).filter((o) => !o).length : 0, visibleOk: oks[0] })
    total += oks.length
    good += oks.filter(Boolean).length
  }
  if (details.notAllowed.length) total += 1 // using a block the task does not offer counts as one failed check
  details.metrics = { steps: first.metrics.steps, blocks: countStatements(program), loops: first.metrics.loops, loopIterations: first.metrics.loopIterations }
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
export function publicSpec(spec) {
  return {
    prompt: spec.prompt ?? '',
    world: clone(spec.world),
    allowedBlocks: clone(spec.allowedBlocks ?? []),
    mode: spec.mode ?? 'blocks',
    starter: clone(spec.starter ?? {}),
    rules: clone(spec.rules ?? {}),
    hiddenCount: (spec.hiddenWorlds ?? []).length,
    leaderboard: spec.leaderboard === true,
    ...(spec.challenge ? { challenge: publicChallenge(spec.challenge) } : {}),
  }
}

// ---- authoring checks -----------------------------------------------------------------------------------------------
export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.prompt !== undefined && !isText(spec.prompt)) problems.push('spec.prompt must be text')
  if (spec.mode !== undefined && !MODES.includes(spec.mode)) problems.push(`spec.mode must be one of ${MODES.join(', ')}`)
  if (spec.leaderboard !== undefined && typeof spec.leaderboard !== 'boolean') problems.push('spec.leaderboard must be true or false')
  if (spec.challenge !== undefined) problems.push(...validateChallenge(spec.challenge, 'robot_grid'))

  const worlds = [spec.world, ...(Array.isArray(spec.hiddenWorlds) ? spec.hiddenWorlds : [])]
  if (spec.hiddenWorlds !== undefined && (!Array.isArray(spec.hiddenWorlds) || spec.hiddenWorlds.length > MAX_HIDDEN)) problems.push(`spec.hiddenWorlds must be a list of at most ${MAX_HIDDEN} worlds`)
  worlds.forEach((w, i) => {
    for (const p of validateWorld(w)) problems.push(`${i === 0 ? 'spec.world' : `spec.hiddenWorlds[${i - 1}]`}: ${p}`)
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
    onlyKeys(rules, [...FLAG_RULES, ...NUMBER_RULES], 'spec.rules', problems)
    for (const r of FLAG_RULES) if (rules[r] !== undefined && typeof rules[r] !== 'boolean') problems.push(`spec.rules.${r} must be true or false`)
    for (const r of NUMBER_RULES) if (rules[r] !== undefined && !(Number.isInteger(rules[r]) && rules[r] >= 1 && rules[r] <= 2000)) problems.push(`spec.rules.${r} must be a whole number from 1 to 2000`)
    if (!rules.reachGoal && !rules.collectAll && !rules.deliverAll) problems.push('spec.rules needs at least one goal: reachGoal, collectAll or deliverAll')
    for (const [i, w] of worlds.entries()) {
      let world
      try { world = normalizeWorld(w) } catch { continue }
      const where = i === 0 ? 'spec.world' : `spec.hiddenWorlds[${i - 1}]`
      if (rules.reachGoal && !world.goal) problems.push(`${where}: reachGoal needs a goal cell`)
      if ((rules.collectAll || rules.deliverAll) && !world.items.some((it) => it.kind === 'item')) problems.push(`${where}: collectAll/deliverAll needs items`)
      if (rules.deliverAll && world.dropZones.length === 0) problems.push(`${where}: deliverAll needs drop zones`)
      if (rules.maxSteps !== undefined && rules.maxSteps > world.stepLimit) problems.push(`${where}: rules.maxSteps is more than the world's stepLimit`)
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
  if (problems.length === 0 && spec.challenge) problems.push(...challengeProblems(spec.challenge, check(spec, solution).details, true))
  return problems
}
