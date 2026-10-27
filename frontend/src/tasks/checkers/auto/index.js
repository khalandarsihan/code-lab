// The automation package: blocks or text -> AST -> deterministic control-system simulation. Pure; used by the browser,
// verify-lessons and the marker.
import { compileBlocks } from './compile.js'
import { checkNames, runProgram } from './engine.js'
import { parseText } from './parse.js'

export * from './ast.js'
export { compileBlocks } from './compile.js'
export { EnvError, MAX_TICKS, clockText, hourOf, isShortRun, normalizeEnv, validateEnv } from './env.js'
export { LIMITS, checkNames, idleRun, runProgram } from './engine.js'
export { GOAL_RULES, judgeGoal, validateGoal, violationSeconds } from './goals.js'
export { parseText } from './parse.js'
export { printExpr, printProgram } from './print.js'
export { programToBlocks } from './blocksOut.js'
export { createSim } from './sim.js'
export { mulberry32, noise, unit } from './rng.js'

/** A student's program as the answer holds it: { mode: "blocks", blocks: <Blockly JSON> } or { mode: "text", text: "..." }. */
export function compileAnswer(answer) {
  if (answer && answer.mode === 'text') return parseText(typeof answer.text === 'string' ? answer.text : '')
  if (answer && answer.mode === 'blocks') return compileBlocks(answer.blocks)
  return { program: { functions: {}, main: [] }, errors: [{ id: null, code: 'no_program', message: 'There is no program yet.' }], warnings: [] }
}

/** Compile, check the names against the machine, then run. Returns { errors, warnings, program, run } with run = null when there are errors. */
export function runAnswer(answer, env, options = {}) {
  const compiled = compileAnswer(answer)
  if (compiled.errors.length) return { ...compiled, run: null }
  const nameErrors = checkNames(compiled.program, env, options.api)
  if (nameErrors.length) return { ...compiled, errors: nameErrors, run: null }
  return { ...compiled, run: runProgram(compiled.program, env, options) }
}
