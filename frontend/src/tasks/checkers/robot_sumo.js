// robot_sumo: the student's robot faces scripted opponents inside a round ring. Push the opponent out of the ring (and stay in)
// to win a match. The program has to beat a stated number of the opponents. The opponents (which tactic, where they start, how
// fast) are kept on the server: a student practises against a sparring partner and is told only how many opponents there are.
//
//   spec:   { prompt?, world, opponents: [ { strategy, start: { x, y, heading }, speed?, power?, radius? } ], beat,
//             allowedBlocks?, mode?, starter?, graph?, rules?, challenge? }
//   world:  a ring world (arena: { shape: "ring", r }) with the student's start, robot and sensors, a painted ring edge if wanted
//           (lines: [{ circle: ... }]), and `opponent` = the SPARRING partner shown to the student (strategy "idle" or "sparring")
//   rules:  maxBlocks, mustUseLoop, mustUseConditional, mustUseFunction, mustUseSensors (about the program only)
//   challenge: { metric: "totalTime" | "blocks", better, tiers } (the total time of all the matches, or the blocks used)
//
// THE PUSH RULE (simplified, deterministic; see nav/sim.js): where the two robots touch, each one's push is how fast it is driving
// into the other along the line between their centres (never negative; a stronger opponent has `power` above 1). The bigger push
// (by at least 1 cm/s) keeps its place and the other is moved back by the overlap; with nearly equal pushes both give way by half.
// A robot whose middle crosses the edge of the ring has lost. Two robots out in the same tick is a draw, and so is a time-out.
import { BLOCK_NAMES, SENSES, blocksUsed, countStatements, usesConditional, usesFunction, usesLoop, usesSense } from './nav/ast.js'
import { compileAnswer } from './nav/index.js'
import { runProgram } from './nav/engine.js'
import { OPPONENTS, normalizeNavWorld, validateNavWorld } from './nav/world.js'
import { PRACTICE_STRATEGIES } from './nav/opponents.js'
import { challengeDetails, challengeProblems, publicChallenge, validateChallenge } from './challenge.js'
import { convertAnswer, emptyAnswer, hasAnswer, solutionForPage } from './robot_nav.js'
import { isObject, isText, onlyKeys, result } from './util.js'

export { convertAnswer, emptyAnswer, hasAnswer, solutionForPage }
export const FIELDS = ['prompt', 'world', 'opponents', 'beat', 'allowedBlocks', 'mode', 'starter', 'graph', 'rules', 'challenge']
const MODES = ['blocks', 'text', 'both']
export const MAX_OPPONENTS = 6
const FLAG_RULES = ['mustUseLoop', 'mustUseConditional', 'mustUseFunction']
const OBJECT_RULES = ['maxBlocks', 'mustUseSensors', ...FLAG_RULES]
const clone = (v) => JSON.parse(JSON.stringify(v))
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d

/** The world of match number `index`: the student's world with that opponent in it. */
export const matchWorld = (spec, index) => ({ ...spec.world, opponent: spec.opponents[index] })

/** Runs every match for a compiled program. Returns [{ run, result: 'won' | 'lost' | 'draw', time }]. */
export function runMatches(spec, program) {
  return spec.opponents.map((_, i) => {
    const run = runProgram(program, matchWorld(spec, i), { record: false })
    const end = run.outcome.end
    const outcome = end === 'won' ? 'won' : end === 'lost' ? 'lost' : end === 'error' || end === 'infinite_loop' ? 'error' : 'draw'
    return { run, result: outcome, time: run.metrics.time }
  })
}

export function check(spec, answer) {
  const rules = spec.rules ?? {}
  const compiled = compileAnswer(answer)
  if (compiled.errors.length) return result(false, 0, { stage: 'invalid', errors: compiled.errors.slice(0, 5), warnings: compiled.warnings ?? [] })
  const { program } = compiled
  const details = { stage: 'ran', errors: [], warnings: compiled.warnings ?? [], notAllowed: [], matches: [], rules: [] }
  if (Array.isArray(spec.allowedBlocks) && spec.allowedBlocks.length) {
    const allowed = new Set(spec.allowedBlocks.map((e) => (typeof e === 'string' ? e : e?.block)))
    for (const name of blocksUsed(program)) if (!allowed.has(name) && name !== 'number') details.notAllowed.push(name)
  }
  const matches = runMatches(spec, program)
  const wins = matches.filter((m) => m.result === 'won').length
  const totalTime = matches.reduce((a, m) => a + m.time, 0)
  const enough = wins >= spec.beat
  // Students are told how each match ended, never who they were playing (that is shown once the task is passed).
  matches.forEach((m, i) => {
    const entry = { number: i + 1, result: m.result, time: round(m.time, 1) }
    if (enough) entry.strategy = spec.opponents[i].strategy
    if (m.run.outcome.message && m.result === 'error') entry.message = m.run.outcome.message
    details.matches.push(entry)
  })
  details.wins = wins
  details.beat = spec.beat
  details.rules.push({ rule: 'beat', ok: enough, actual: wins })
  const marks = {}
  if (rules.maxBlocks !== undefined) marks.maxBlocks = countStatements(program) <= rules.maxBlocks
  if (rules.mustUseLoop) marks.mustUseLoop = usesLoop(program)
  if (rules.mustUseConditional) marks.mustUseConditional = usesConditional(program)
  if (rules.mustUseFunction) marks.mustUseFunction = usesFunction(program)
  if (rules.mustUseSensors) marks.mustUseSensors = rules.mustUseSensors.every((s) => usesSense(program, [s]))
  let total = spec.opponents.length // each match is one check; "enough wins" is judged on top of them
  let good = wins
  for (const [rule, ok] of Object.entries(marks)) {
    details.rules.push({ rule, ok })
    total += 1
    if (ok) good += 1
  }
  if (details.notAllowed.length) total += 1
  details.metrics = { totalTime: round(totalTime), wins, blocks: countStatements(program) }
  let passed = details.rules.every((r) => r.ok) && details.notAllowed.length === 0
  if (spec.challenge) {
    const c = challengeDetails(spec.challenge, details.metrics[spec.challenge.metric], passed)
    details.challenge = c
    total += 1
    if (passed && c.stars >= 1) good += 1
    passed = passed && c.stars >= 1
  }
  return result(passed, total === 0 ? 0 : good / total, details)
}

/** What a student's page gets: the practice world (with a sparring partner), how many opponents and how many must be beaten. */
export function publicSpec(spec) {
  return {
    prompt: spec.prompt ?? '',
    world: clone(spec.world),
    allowedBlocks: clone(spec.allowedBlocks ?? []),
    mode: spec.mode ?? 'blocks',
    starter: clone(spec.starter ?? {}),
    graph: clone(spec.graph ?? []),
    rules: clone(spec.rules ?? {}),
    opponentCount: spec.opponents.length,
    beat: spec.beat,
    ...(spec.challenge ? { challenge: publicChallenge(spec.challenge) } : {}),
  }
}

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.prompt !== undefined && !isText(spec.prompt)) problems.push('spec.prompt must be text')
  if (spec.mode !== undefined && !MODES.includes(spec.mode)) problems.push(`spec.mode must be one of ${MODES.join(', ')}`)
  for (const p of validateNavWorld(spec.world)) problems.push(`spec.world: ${p}`)
  if (!problems.length) {
    const w = normalizeNavWorld(spec.world)
    if (!w.ring) problems.push('spec.world must be a round ring (arena: { shape: "ring", r })')
    if (!w.opponent || !PRACTICE_STRATEGIES.includes(w.opponent.strategy)) problems.push(`spec.world.opponent is the sparring partner students practise against: its strategy must be one of ${PRACTICE_STRATEGIES.join(', ')}`)
  }
  if (!Array.isArray(spec.opponents) || spec.opponents.length < 1 || spec.opponents.length > MAX_OPPONENTS) problems.push(`spec.opponents must be a list of 1 to ${MAX_OPPONENTS} opponents`)
  else {
    spec.opponents.forEach((o, i) => {
      for (const p of validateNavWorld({ ...spec.world, opponent: o })) problems.push(`spec.opponents[${i}]: ${p}`)
      if (isObject(o) && !OPPONENTS.includes(o.strategy)) problems.push(`spec.opponents[${i}].strategy must be one of ${OPPONENTS.join(', ')}`)
    })
  }
  if (!Number.isInteger(spec.beat) || spec.beat < 1 || (Array.isArray(spec.opponents) && spec.beat > spec.opponents.length)) problems.push('spec.beat must be a whole number from 1 to the number of opponents')
  if (spec.allowedBlocks !== undefined) {
    if (!Array.isArray(spec.allowedBlocks)) problems.push('spec.allowedBlocks must be a list')
    else for (const e of spec.allowedBlocks) {
      const name = typeof e === 'string' ? e : isObject(e) ? e.block : null
      if (!BLOCK_NAMES.includes(name)) problems.push(`spec.allowedBlocks: unknown block ${JSON.stringify(e)}`)
    }
  }
  if (spec.rules !== undefined) {
    if (!isObject(spec.rules)) problems.push('spec.rules must be an object')
    else {
      onlyKeys(spec.rules, OBJECT_RULES, 'spec.rules', problems)
      for (const r of FLAG_RULES) if (spec.rules[r] !== undefined && typeof spec.rules[r] !== 'boolean') problems.push(`spec.rules.${r} must be true or false`)
      if (spec.rules.maxBlocks !== undefined && !(Number.isInteger(spec.rules.maxBlocks) && spec.rules.maxBlocks >= 1 && spec.rules.maxBlocks <= 200)) problems.push('spec.rules.maxBlocks must be a whole number from 1 to 200')
      if (spec.rules.mustUseSensors !== undefined && !(Array.isArray(spec.rules.mustUseSensors) && spec.rules.mustUseSensors.every((s) => SENSES.includes(s)))) problems.push('spec.rules.mustUseSensors must list readings')
    }
  }
  if (spec.challenge !== undefined) problems.push(...validateChallenge(spec.challenge, 'robot_sumo'))
  if (spec.starter !== undefined && !isObject(spec.starter)) problems.push('spec.starter must be an object')
  if (!isObject(solution) || (solution.mode !== 'blocks' && solution.mode !== 'text')) problems.push('the solution must be { mode: "blocks", blocks } or { mode: "text", text }')
  else if ((spec.mode ?? 'blocks') === 'blocks' && solution.mode === 'text' && !convertAnswer(solution, 'blocks')) problems.push('the solution cannot be shown as blocks')
  if (problems.length === 0) {
    const out = check(spec, solution)
    const compiled = compileAnswer(solution)
    if (out.details.wins < spec.beat) problems.push(`the solution only beats ${out.details.wins} of the ${spec.beat} opponents it must beat`)
    else {
      // Not a lucky start: it must also win when the start is nudged a little. A match is a chaotic little system (a robot that
      // turns a hair earlier meets the opponent somewhere else), so most nudges, not all of them, have to win.
      let held = 0
      const nudges = [[0.5, 0, 0], [-0.5, 0, 0], [0, 0.5, 0], [0, -0.5, 0], [0, 0, 1], [0, 0, -1]]
      for (const [dx, dy, dh] of nudges) {
        const moved = { ...spec, world: { ...spec.world, start: { ...spec.world.start, x: spec.world.start.x + dx, y: spec.world.start.y + dy, heading: (spec.world.start.heading ?? 0) + dh } } }
        if (runMatches(moved, compiled.program).filter((m) => m.result === 'won').length >= spec.beat) held++
      }
      if (held < 4) problems.push(`the solution only beats enough opponents from ${held} of 6 slightly different starts: the task is too fragile (make the solution steadier or the opponents easier)`)
    }
    if (spec.challenge && !problems.length) problems.push(...challengeProblems(spec.challenge, out.details))
  }
  return problems
}
