// trace_table: the student fills in a table of variable values after each step of a short program shown on the screen.
//
//   spec:   { prompt?, program: "text", inputs?: { name: number | true | false }, columns?: [name] }
//   answer: { cells: { "<row>.<name>": "text" } }          rows count from 0; the "start" row (the inputs) is given, not asked
//   solution (the lesson's canonical answer): the same shape, written by `npm run trace-solutions` from the program and CHECKED here
//
// The expected table is COMPUTED from the program by auto/trace.js every time, in the browser, in verify-lessons and on the marker.
// An author never types a value, so the table cannot be wrong; the lesson's `solution` is only a copy (for "Show solution") and
// verify-lessons fails when it differs from the computed table.
import { traceProgram, formatValue, sameValue, MAX_COLUMNS } from './auto/trace.js'
import { parseText } from './auto/parse.js'
import { isObject, isText, onlyKeys, result } from './util.js'

export const FIELDS = ['prompt', 'program', 'inputs', 'columns']
const NAME = /^[a-z_][a-z0-9_]{0,29}$/

/** Parses the program and traces it. Never throws: { ok, problem?, rows, columns, inputs }. */
export function tableOf(spec) {
  const parsed = parseText(isText(spec?.program) ? spec.program : '')
  if (parsed.errors.length) return { ok: false, problem: parsed.errors[0].message, rows: [], columns: [], inputs: {} }
  const inputs = isObject(spec.inputs) ? spec.inputs : {}
  const trace = traceProgram(parsed.program, inputs)
  if (!trace.ok) return { ok: false, problem: trace.problem, rows: trace.rows, columns: trace.vars, inputs }
  const columns = Array.isArray(spec.columns) && spec.columns.length ? spec.columns : trace.vars
  return { ok: true, rows: trace.rows, columns, inputs, vars: trace.vars }
}

/** The page's skeleton: the lines each row runs and the column names (the values come from the same function, the marker checks them). */
export const skeleton = (spec) => {
  const t = tableOf(spec)
  return { ok: t.ok, problem: t.problem, columns: t.columns, inputs: t.inputs, lines: t.rows.map((r) => r.line) }
}

/** { "0.total": "0", ... }: the expected text of every cell that has a value. */
export function expectedCells(spec) {
  const t = tableOf(spec)
  const cells = {}
  if (!t.ok) return cells
  t.rows.forEach((row, r) => { for (const c of t.columns) if (Object.hasOwn(row.values, c)) cells[`${r}.${c}`] = formatValue(row.values[c]) })
  return cells
}

export const emptyAnswer = () => ({ cells: {} })
export const hasAnswer = (_spec, answer) => isObject(answer?.cells) && Object.values(answer.cells).some((v) => String(v ?? '').trim() !== '')

export function check(spec, answer) {
  const t = tableOf(spec)
  if (!t.ok) return result(false, 0, { error: 'program' })
  const typed = isObject(answer?.cells) ? answer.cells : {}
  const cells = {}
  let right = 0
  let total = 0
  t.rows.forEach((row, r) => {
    for (const c of t.columns) {
      const key = `${r}.${c}`
      const expected = Object.hasOwn(row.values, c) ? row.values[c] : undefined
      const ok = sameValue(Object.hasOwn(typed, key) ? typed[key] : '', expected)
      cells[key] = ok
      total++
      if (ok) right++
    }
  })
  return result(right === total, total ? right / total : 0, { cells })
}

/** Nothing here is secret: the table is an exercise on a program that is on the screen. The page gets the program and the inputs. */
export function publicSpec(spec) {
  return { prompt: spec.prompt ?? '', program: spec.program, inputs: { ...(spec.inputs ?? {}) }, columns: spec.columns ? [...spec.columns] : [] }
}

/** The canonical answer, worked out from the program (what "Show solution" shows). */
export const solutionForPage = (spec) => ({ cells: expectedCells(spec) })

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (spec.prompt !== undefined && !isText(spec.prompt)) problems.push('spec.prompt must be text')
  if (!isText(spec.program) || spec.program.trim() === '') return [...problems, 'spec.program is required (a short program in the Python-like language)']
  if (spec.inputs !== undefined) {
    if (!isObject(spec.inputs)) problems.push('spec.inputs must be an object of name: number or true/false')
    else for (const [k, v] of Object.entries(spec.inputs)) if (!NAME.test(k) || !(typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))) problems.push(`spec.inputs.${k} must be a variable name with a number or true/false`)
  }
  if (problems.length) return problems
  const t = tableOf(spec)
  if (!t.ok) return [...problems, `the program cannot be traced: ${t.problem}`]
  if (t.rows.length < 2) problems.push('the program makes fewer than 2 steps (a trace table needs a few rows)')
  if (t.columns.length > MAX_COLUMNS) problems.push(`more than ${MAX_COLUMNS} columns: use "columns" to choose the variables to show`)
  if (spec.columns !== undefined && !(Array.isArray(spec.columns) && spec.columns.length >= 1 && spec.columns.every((c) => t.vars.includes(c)))) problems.push('spec.columns must list variables the program sets')
  // the lesson's `solution` is a copy of the computed table: it must be identical
  const want = JSON.stringify(Object.entries(expectedCells(spec)).sort())
  const have = isObject(solution) && isObject(solution.cells) ? JSON.stringify(Object.entries(solution.cells).sort()) : null
  if (have !== want) problems.push('the solution differs from the table computed from the program: run `npm run trace-solutions` to write it')
  return problems
}
