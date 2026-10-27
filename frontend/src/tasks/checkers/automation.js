// automation: the student writes a control program (blocks or Python-like text) for a simulated machine (a greenhouse, a traffic
// junction, an automatic door, an alarm ...) and it has to meet the goal rules, in the scenario shown AND in hidden scenarios the
// student never sees (other weather, other random seeds), so the program must work in general, not only here.
//
//   spec:   { prompt?, env, schedule?: [event], hiddenScenarios?: [scenario], mode?: "blocks"|"text"|"both", allowedBlocks?: [...],
//             api?: { sensors?: [name], actuators?: [name] }, starter?: { mode?, blocks?, text? }, graph?: [var], goals: [goal, ...] }
//   answer: { mode: "blocks", blocks: <Blockly JSON> }  or  { mode: "text", text: "..." }      (+ optional `metrics` for the teacher; never trusted)
//
//   goals   (checkers/auto/goals.js) inRange, maxValue, minValue, maxOvershoot, endsInRange, maxStarts, maxSwitches, maxResource, never,
//           respondsWithin; and about the program: maxBlocks, mustUseLoop, mustUseConditional, mustUseFunction, mustUseTimer,
//           mustUseVariable, mustUseSensors. A goal may carry an `id`, so a hidden scenario can change its threshold.
//   hidden scenario  { label?, seed?, start?, vars?: { name: {init, ...} }, dynamics?: { id: {...} }, sensors?: { name: {...} },
//                      actuators?: { name: {...} }, events?: [...] (replaces the schedule), addEvents?: [...], goals?: { id: {...} } }
//
// The same function runs in the browser (local demo), in `npm run verify-lessons` and in the marker. The program is compiled to a safe
// AST and simulated (auto/), so no student code is ever executed.
import { BLOCK_NAMES, blocksUsed, countStatements, emptyBlocks, sensorsUsed, usesConditional, usesFunction, usesLoop, usesTimer, usesVariable } from './auto/ast.js'
import { programToBlocks } from './auto/blocksOut.js'
import { checkNames, runProgram } from './auto/engine.js'
import { EnvError, normalizeEnv, validateEnv } from './auto/env.js'
import { judgeGoal, validateGoal } from './auto/goals.js'
import { compileAnswer } from './auto/index.js'
import { parseText } from './auto/parse.js'
import { printProgram } from './auto/print.js'
import { isObject, isText, onlyKeys, result } from './util.js'

export const FIELDS = ['prompt', 'env', 'schedule', 'hiddenScenarios', 'allowedBlocks', 'api', 'mode', 'starter', 'graph', 'goals']
export const MODES = ['blocks', 'text', 'both']
export const MAX_HIDDEN = 5
export const MAX_GOALS = 12
export const PROGRAM_RULES = ['maxBlocks', 'mustUseLoop', 'mustUseConditional', 'mustUseFunction', 'mustUseTimer', 'mustUseVariable', 'mustUseSensors']
/** How far inside a limit the canonical solution must be, so a result does not hang on a hair. */
export const MIN_SLACK = 0.02
const clone = (v) => JSON.parse(JSON.stringify(v))
const round = (v, d = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v)

// ---- answers --------------------------------------------------------------------------------------------------------
const startMode = (spec) => spec.starter?.mode ?? (spec.mode === 'text' ? 'text' : 'blocks')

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
  if (startMode(spec) === 'text') return { mode: 'text', text: isText(starter.text) ? starter.text : '' }
  if (isObject(starter.blocks)) return { mode: 'blocks', blocks: clone(starter.blocks) }
  if (isText(starter.text) && starter.text.trim()) return convertAnswer({ mode: 'text', text: starter.text }, 'blocks') ?? { mode: 'text', text: starter.text }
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
  const theirs = asText(emptyAnswer(spec))
  if (mine === null || theirs === null) return JSON.stringify(answer) !== JSON.stringify(emptyAnswer(spec))
  return mine !== theirs && mine.trim() !== '# no commands yet'
}

/** The canonical solution in the form this task's page holds (a blocks task shows it as blocks). */
export function solutionForPage(spec, solution) {
  const mode = (spec.mode ?? 'blocks') === 'text' ? 'text' : 'blocks'
  return convertAnswer(solution, mode) ?? solution
}

// ---- scenarios --------------------------------------------------------------------------------------------------------
const patchList = (list, patches, key) => list.map((item) => (patches && Object.hasOwn(patches, item[key]) ? { ...item, ...patches[item[key]] } : item))

/** The environment of one scenario: the task's own (index 0, the one the student sees) or a hidden one. */
export function scenarioEnv(spec, scenario) {
  const env = clone(spec.env)
  const events = [...(env.events ?? []), ...(spec.schedule ?? [])]
  if (!scenario) return normalizeEnv({ ...env, events })
  if (scenario.seed !== undefined) env.seed = scenario.seed
  if (scenario.start !== undefined) env.start = scenario.start
  for (const [name, patch] of Object.entries(scenario.vars ?? {})) env.vars[name] = { ...env.vars[name], ...patch }
  env.dynamics = patchList(env.dynamics ?? [], scenario.dynamics, 'id')
  env.sensors = patchList(env.sensors ?? [], scenario.sensors, 'name')
  env.actuators = patchList(env.actuators ?? [], scenario.actuators, 'name')
  const base = scenario.events ?? events
  return normalizeEnv({ ...env, events: [...base, ...(scenario.addEvents ?? [])] })
}

/** The goals of one scenario: the task's goals, with the thresholds a hidden scenario changes. */
export function scenarioGoals(spec, scenario) {
  return (spec.goals ?? []).map((g) => (scenario?.goals && g.id !== undefined && Object.hasOwn(scenario.goals, g.id) ? { ...g, ...scenario.goals[g.id] } : g))
}

const runGoals = (spec) => (spec.goals ?? []).filter((g) => !PROGRAM_RULES.includes(g.rule))
const programGoals = (spec) => (spec.goals ?? []).filter((g) => PROGRAM_RULES.includes(g.rule))

/** Runs a compiled program on every scenario of a task. Returns [{ index, run, marks }] (marks[i] judges goal i, null for program goals). */
export function runAll(spec, program, options = {}) {
  const scenarios = [undefined, ...(spec.hiddenScenarios ?? [])]
  return scenarios.map((sc, index) => {
    const env = scenarioEnv(spec, sc)
    const run = runProgram(program, env, { record: options.record ?? false })
    const goals = scenarioGoals(spec, sc)
    return { index, run, marks: goals.map((g) => (PROGRAM_RULES.includes(g.rule) ? null : judgeGoal(g, run))) }
  })
}

function programVerdict(goal, program) {
  switch (goal.rule) {
    case 'maxBlocks': return countStatements(program) <= goal.atMost
    case 'mustUseLoop': return usesLoop(program)
    case 'mustUseConditional': return usesConditional(program)
    case 'mustUseFunction': return usesFunction(program)
    case 'mustUseTimer': return usesTimer(program)
    case 'mustUseVariable': return usesVariable(program)
    case 'mustUseSensors': return goal.names.every((n) => sensorsUsed(program).includes(n))
    default: return false
  }
}

export function check(spec, answer) {
  const compiled = compileAnswer(answer)
  if (compiled.errors.length) return result(false, 0, { stage: 'invalid', errors: compiled.errors.slice(0, 5), warnings: compiled.warnings ?? [] })
  const { program } = compiled
  const env = scenarioEnv(spec)
  const nameErrors = checkNames(program, env, spec.api)
  if (nameErrors.length) return result(false, 0, { stage: 'invalid', errors: nameErrors.slice(0, 5), warnings: compiled.warnings ?? [] })
  const details = { stage: 'ran', errors: [], warnings: compiled.warnings ?? [], notAllowed: [], scenarios: [], goals: [] }
  if (Array.isArray(spec.allowedBlocks) && spec.allowedBlocks.length) {
    const allowed = new Set(spec.allowedBlocks.map((e) => (typeof e === 'string' ? e : e?.block)))
    for (const name of blocksUsed(program)) if (!allowed.has(name) && name !== 'number') details.notAllowed.push(name)
  }
  const perScenario = runAll(spec, program)
  perScenario.forEach(({ index, run }) => {
    const entry = { hidden: index > 0, end: run.outcome.end, code: run.outcome.code }
    if (index === 0) { entry.message = run.outcome.message; entry.stmt = run.outcome.stmt; entry.notes = run.outcome.notes }
    details.scenarios.push(entry)
  })
  let total = 0
  let good = 0
  const goals = spec.goals ?? []
  goals.forEach((goal, i) => {
    if (PROGRAM_RULES.includes(goal.rule)) {
      const ok = programVerdict(goal, program)
      details.goals.push({ index: i, rule: goal.rule, id: goal.id ?? null, ok, hiddenFailed: 0, visibleOk: ok, actual: null })
      total++
      if (ok) good++
      return
    }
    const oks = perScenario.map((p) => p.marks[i].ok)
    details.goals.push({ index: i, rule: goal.rule, id: goal.id ?? null, ok: oks.every(Boolean), hiddenFailed: oks.slice(1).filter((o) => !o).length, visibleOk: oks[0], actual: perScenario[0].marks[i].actual })
    total += oks.length
    good += oks.filter(Boolean).length
  })
  details.scenarios.forEach((s, k) => { s.passed = perScenario[k].marks.every((m) => m === null || m.ok) })
  if (details.notAllowed.length) total += 1
  const first = perScenario[0].run
  details.metrics = { blocks: countStatements(program), switches: first.metrics.switches, starts: first.metrics.starts, resources: Object.fromEntries(Object.entries(first.metrics.resources).map(([k, v]) => [k, round(v)])), end: first.outcome.end }
  const passed = details.goals.every((g) => g.ok) && details.notAllowed.length === 0
  return result(passed, total === 0 ? (passed ? 1 : 0) : good / total, details)
}

// ---- what a student's page gets ---------------------------------------------------------------------------------------
/** The machine and the scenario the student sees, the blocks on offer, the starter and the goal rules (their checklist). No hidden scenario, no solution. */
export function publicSpec(spec) {
  return {
    prompt: spec.prompt ?? '',
    env: clone(spec.env),
    schedule: clone(spec.schedule ?? []),
    allowedBlocks: clone(spec.allowedBlocks ?? []),
    api: clone(spec.api ?? {}),
    mode: spec.mode ?? 'blocks',
    starter: clone(spec.starter ?? {}),
    graph: clone(spec.graph ?? []),
    goals: clone(spec.goals ?? []),
    hiddenCount: (spec.hiddenScenarios ?? []).length,
  }
}

/** Texts that must never reach a student's browser in the Frappe build: the hidden scenarios. */
export const secretTexts = (spec) => (spec.hiddenScenarios ?? []).map((s) => JSON.stringify(s))

// ---- authoring checks -----------------------------------------------------------------------------------------------
export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.prompt !== undefined && !isText(spec.prompt)) problems.push('spec.prompt must be text')
  if (spec.mode !== undefined && !MODES.includes(spec.mode)) problems.push(`spec.mode must be one of ${MODES.join(', ')}`)
  const envProblems = validateEnv(spec.env)
  if (envProblems.length) return [...problems, ...envProblems.map((p) => `spec.env: ${p}`)]
  if (spec.schedule !== undefined && !Array.isArray(spec.schedule)) problems.push('spec.schedule must be a list of events')
  let base
  try { base = scenarioEnv(spec) } catch (e) { return [...problems, `spec.schedule: ${e.message}`] }
  if (spec.graph !== undefined && !(Array.isArray(spec.graph) && spec.graph.length <= 4 && spec.graph.every((g) => Object.hasOwn(spec.env.vars, g)))) problems.push('spec.graph must list up to 4 variables of the environment')
  if (spec.hiddenScenarios !== undefined && (!Array.isArray(spec.hiddenScenarios) || spec.hiddenScenarios.length > MAX_HIDDEN)) problems.push(`spec.hiddenScenarios must be a list of at most ${MAX_HIDDEN} scenarios`)
  for (const [i, sc] of (Array.isArray(spec.hiddenScenarios) ? spec.hiddenScenarios : []).entries()) {
    const where = `spec.hiddenScenarios[${i}]`
    if (!isObject(sc)) { problems.push(`${where} must be an object`); continue }
    onlyKeys(sc, ['label', 'seed', 'start', 'vars', 'dynamics', 'sensors', 'actuators', 'events', 'addEvents', 'goals'], where, problems)
    try { scenarioEnv(spec, sc) } catch (e) { problems.push(`${where}: ${e instanceof EnvError ? e.message : 'could not be built'}`) }
    for (const id of Object.keys(sc.goals ?? {})) if (!(spec.goals ?? []).some((g) => g.id === id)) problems.push(`${where}: goals.${id} matches no goal id`)
  }
  if (spec.allowedBlocks !== undefined) {
    if (!Array.isArray(spec.allowedBlocks)) problems.push('spec.allowedBlocks must be a list')
    else for (const e of spec.allowedBlocks) if (!BLOCK_NAMES.includes(typeof e === 'string' ? e : e?.block)) problems.push(`spec.allowedBlocks: unknown block ${JSON.stringify(e)} (known: ${BLOCK_NAMES.join(', ')})`)
  }
  if (spec.api !== undefined) {
    if (!isObject(spec.api)) problems.push('spec.api must be { sensors?, actuators? }')
    else {
      onlyKeys(spec.api, ['sensors', 'actuators'], 'spec.api', problems)
      for (const n of spec.api.sensors ?? []) if (base.sensorIndex[n] === undefined) problems.push(`spec.api.sensors: no sensor "${n}"`)
      for (const n of spec.api.actuators ?? []) if (base.actIndex[n] === undefined) problems.push(`spec.api.actuators: no machine "${n}"`)
    }
  }
  const goals = spec.goals
  if (!Array.isArray(goals) || goals.length === 0 || goals.length > MAX_GOALS) problems.push(`spec.goals must be a list of 1 to ${MAX_GOALS} goal rules`)
  else {
    const ids = goals.map((g) => g?.id).filter((x) => x !== undefined)
    if (new Set(ids).size !== ids.length) problems.push('spec.goals: duplicate id')
    goals.forEach((g, i) => {
      const where = `spec.goals[${i}]`
      if (g && PROGRAM_RULES.includes(g.rule)) {
        if (g.rule === 'maxBlocks' && !(Number.isInteger(g.atMost) && g.atMost >= 1 && g.atMost <= 200)) problems.push(`${where}: maxBlocks needs atMost (1 to 200)`)
        if (g.rule === 'mustUseSensors' && !(Array.isArray(g.names) && g.names.length && g.names.every((n) => base.sensorIndex[n] !== undefined))) problems.push(`${where}: mustUseSensors needs names of sensors`)
      } else problems.push(...validateGoal(g, base, where))
    })
    if (!goals.some((g) => g && !PROGRAM_RULES.includes(g.rule))) problems.push('spec.goals needs at least one goal about the machine (not only about the program)')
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
  if (!isObject(solution) || (solution.mode !== 'blocks' && solution.mode !== 'text')) problems.push('the solution must be { mode: "blocks", blocks } or { mode: "text", text }')
  else if ((spec.mode ?? 'blocks') === 'blocks' && solution.mode === 'text' && !convertAnswer(solution, 'blocks')) problems.push('the solution cannot be shown as blocks (it uses something only text can say)')
  else if ((spec.mode ?? 'blocks') === 'text' && solution.mode === 'blocks') problems.push('a "text" task needs a text solution')

  if (problems.length === 0) problems.push(...marginProblems(spec, solution))
  return problems
}

// ---- margins: results must not hang on a hair -----------------------------------------------------------------------
/** Runs the canonical solution in every scenario, then again with other seeds, and looks at how far inside each limit it is. */
function marginProblems(spec, solution) {
  const compiled = compileAnswer(solution)
  if (compiled.errors.length) return [`the solution does not compile: ${compiled.errors[0].message}`]
  const nameErrors = checkNames(compiled.program, scenarioEnv(spec), spec.api)
  if (nameErrors.length) return [`the solution does not fit the machine: ${nameErrors[0].message}`]
  const problems = []
  const where = (i) => (i === 0 ? 'the scenario' : `hidden scenario ${i}`)
  const goals = spec.goals
  const base = runAll(spec, compiled.program)
  base.forEach(({ run, marks }, i) => {
    if (run.outcome.end !== 'complete') problems.push(`${where(i)}: the solution stops with an error: ${run.outcome.message}`)
    marks.forEach((m, g) => {
      if (m === null) return
      if (!m.ok) problems.push(`${where(i)}: the solution does not meet goal ${g + 1} ("${goals[g].rule}", measured ${m.actual})`)
      else if (m.slack < MIN_SLACK) problems.push(`${where(i)}: the solution only just meets goal ${g + 1} ("${goals[g].rule}", measured ${m.actual}); loosen the limit or change the machine so results are not borderline`)
    })
  })
  for (const [g, goal] of goals.entries()) if (PROGRAM_RULES.includes(goal.rule) && !programVerdict(goal, compiled.program)) problems.push(`the solution does not meet program goal ${g + 1} ("${goal.rule}")`)
  if (problems.length) return problems
  // other seeds: anything random (sensor noise, cars arriving) must not decide the verdict
  for (let bump = 1; bump <= 3; bump++) {
    const seeded = { ...spec, env: { ...spec.env, seed: (spec.env.seed ?? 1) + bump * 101 }, hiddenScenarios: (spec.hiddenScenarios ?? []).map((s) => ({ ...s, seed: (s.seed ?? spec.env.seed ?? 1) + bump * 101 })) }
    runAll(seeded, compiled.program).forEach(({ marks }, i) => {
      const failed = marks.findIndex((m) => m !== null && !m.ok)
      if (failed >= 0) problems.push(`${where(i)}: the solution fails goal ${failed + 1} ("${goals[failed].rule}") when the random seed changes; the task is too fragile (widen the limits or make the solution steadier)`)
    })
    if (problems.length) break
  }
  return problems
}
