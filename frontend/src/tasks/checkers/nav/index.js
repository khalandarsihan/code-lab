// The navigation package: blocks or text -> AST -> deterministic continuous simulation. Pure; used by the browser,
// verify-lessons and the marker.
import { compileBlocks } from './compile.js'
import { runProgram } from './engine.js'
import { parseText } from './parse.js'

export * from './ast.js'
export { compileBlocks } from './compile.js'
export { LIMITS, runProgram } from './engine.js'
export { parseText } from './parse.js'
export { printExpr, printProgram } from './print.js'
export { programToBlocks } from './blocksOut.js'
export { createSim, inZone } from './sim.js'
export { DT, normalizeNavWorld, validateNavWorld } from './world.js'

/** A student's program as the answer holds it: { mode: "blocks", blocks: <Blockly JSON> } or { mode: "text", text: "..." }. */
export function compileAnswer(answer) {
  if (answer && answer.mode === 'text') return parseText(typeof answer.text === 'string' ? answer.text : '')
  if (answer && answer.mode === 'blocks') return compileBlocks(answer.blocks)
  return { program: { functions: {}, main: [] }, errors: [{ id: null, code: 'no_program', message: 'There is no program yet.' }], warnings: [] }
}

/** Compile, then run on one world. Returns { errors, warnings, program, run } with run = null when the program has errors. */
export function runAnswer(answer, world, options) {
  const compiled = compileAnswer(answer)
  if (compiled.errors.length) return { ...compiled, run: null }
  return { ...compiled, run: runProgram(compiled.program, world, options) }
}
