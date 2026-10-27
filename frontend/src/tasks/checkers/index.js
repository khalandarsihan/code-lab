// The task checkers. ONE copy of this folder is used by the browser, by `npm run verify-lessons` and by the marker
// service (Dockerfile copies it), so a test marked on the server uses exactly the logic the student saw.
//
//   checkTask(type, spec, answer) -> { passed, score (0..1), details }   details carry feedback that is safe to show AFTER answering
//   publicSpec(type, spec)        -> the spec without correct answers, reasons, safe tags or goals: all a student's page may get
//   validateTask(type, spec, solution) -> list of problems (empty = fine)
//   emptyAnswer(type, spec), hasAnswer(type, spec, answer)
import * as fileexplorer from './fileexplorer.js'
import * as fillblanks from './fillblanks.js'
import * as hotspot from './hotspot.js'
import * as match from './match.js'
import * as mcq from './mcq.js'
import * as ml_classify from './ml_classify.js'
import * as ml_intent from './ml_intent.js'
import * as ml_tree from './ml_tree.js'
import * as ai_check from './ai_check.js'
import * as automation from './automation.js'
import * as circuit from './circuit.js'
import * as passwordmeter from './passwordmeter.js'
import * as robot_grid from './robot_grid.js'
import * as robot_nav from './robot_nav.js'
import * as robot_sumo from './robot_sumo.js'
import * as scenario from './scenario.js'
import * as sort from './sort.js'
import * as spreadsheet from './spreadsheet.js'
import * as trace_table from './trace_table.js'
import * as typing from './typing.js'
import { result } from './util.js'

export const CHECKERS = { mcq, match, sort, hotspot, scenario, typing, fileexplorer, spreadsheet, fillblanks, passwordmeter, robot_grid, robot_nav, robot_sumo, circuit, automation, trace_table, ml_classify, ml_tree, ml_intent, ai_check }
export const TASK_TYPES = Object.keys(CHECKERS)
export const isTaskType = (type) => Object.hasOwn(CHECKERS, type)

/** Never throws: a broken answer (wrong shape, hostile values) is simply a failed answer. */
export function checkTask(type, spec, answer) {
  const checker = CHECKERS[type]
  if (!checker) return result(false, 0, { error: 'unknown-type' })
  try {
    const out = checker.check(spec, answer)
    return { passed: out.passed, score: out.score, details: out.details }
  } catch {
    return result(false, 0, { invalid: true })
  }
}

export const publicSpec = (type, spec) => CHECKERS[type].publicSpec(spec)

/** Texts that must never be in a public spec or in the Frappe build: reasons, explanations, feedback, goals and typed answers. */
export function secretTexts(type, spec) {
  if (type === 'mcq') return [spec.explanation]
  if (type === 'hotspot') return spec.segments.map((s) => s.reason).filter(Boolean)
  if (type === 'scenario') return Object.values(spec.nodes).flatMap((n) => (n.choices ?? []).map((c) => c.feedback))
  if (type === 'fillblanks') return Object.values(spec.blanks).flatMap((b) => (b.options ? [] : b.answers))
  if (type === 'fileexplorer' || type === 'spreadsheet') return spec.goals.map((g) => g.label)
  if (type === 'robot_grid') return (spec.hiddenWorlds ?? []).map((w) => JSON.stringify(w))
  if (type === 'robot_nav') return (spec.hiddenWorlds ?? []).map((w) => JSON.stringify(w))
  if (type === 'robot_sumo') return (spec.opponents ?? []).map((o) => JSON.stringify(o))
  if (type === 'circuit') return CHECKERS.circuit.secretTexts(spec)
  if (type === 'automation') return CHECKERS.automation.secretTexts(spec)
  if (['ml_classify', 'ml_tree', 'ml_intent', 'ai_check'].includes(type)) return CHECKERS[type].secretTexts(spec)
  return []
}
export const emptyAnswer = (type, spec) => CHECKERS[type].emptyAnswer(spec)
/** The canonical answer in the shape the page holds (most types: as it is; a robot task in blocks mode: as blocks). */
export const solutionForPage = (type, spec, solution) => CHECKERS[type]?.solutionForPage?.(spec, solution) ?? solution
export const hasAnswer = (type, spec, answer) => {
  try {
    return Boolean(CHECKERS[type]?.hasAnswer(spec, answer))
  } catch {
    return false
  }
}

/** Problems with a task spec and its canonical answer (the "solution"). An empty list means it is fine. */
export function validateTask(type, spec, solution) {
  const checker = CHECKERS[type]
  if (!checker) return [`unknown task type "${type}"`]
  const problems = checker.validateSpec(spec, solution)
  if (problems.length) return problems
  // The canonical answer must pass, and an empty answer must not.
  if (solution === undefined) return ['the task has no "solution" (a canonical answer)']
  const good = checkTask(type, spec, solution)
  if (!good.passed) problems.push('the canonical solution does not pass the checker')
  const empty = checkTask(type, spec, emptyAnswer(type, spec))
  if (empty.passed) problems.push('an empty answer passes the checker (the task is already solved, or the goals are too weak)')
  try {
    publicSpec(type, spec)
  } catch (e) {
    problems.push(`publicSpec failed: ${e.message}`)
  }
  return problems
}
