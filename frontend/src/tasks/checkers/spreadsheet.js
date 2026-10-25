// spreadsheet: a small editable grid (up to 10 x 10) with formulas (see formula.js) and a bar chart of a chosen range.
// spec:   { prompt?, rows, cols, cells: { "A1": "5", "B1": "=A1*2" }, locked?: ["A1"], chart?: true, goals: [goal] }
//   goal  { label, type: "value", cell, equals: number | text, tolerance? }      the cell shows this value
//         { label, type: "formula", cell, functions?: ["SUM"], references?: ["A1:A5"] }   the cell holds a formula (using these functions)
//         { label, type: "chart", range: "B2:B6" }                              the chart shows this range
// answer: { cells: { "A1": "5", "B6": "=SUM(B1:B5)" }, chart: { range: "B2:B6" } | null }
import { FUNCTIONS, evaluateSheet, expandRange, functionsUsed, normalizeRange, parseCell, parseFormula, parseRef, referencesOf } from './formula.js'
import { isInt, isNonEmptyText, isObject, normalizeLoose, onlyKeys, result } from './util.js'

export const FIELDS = ['prompt', 'rows', 'cols', 'cells', 'locked', 'chart', 'goals']
export const GOAL_TYPES = ['value', 'formula', 'chart']
const MAX_CELL_TEXT = 120

export const emptyAnswer = () => ({ cells: {}, chart: null })
export const hasAnswer = (_spec, answer) => (isObject(answer?.cells) && Object.keys(answer.cells).length > 0) || Boolean(answer?.chart)

/** The sheet the student ends with: the starting cells with the student's entries on top (locked cells cannot change). */
export function mergedCells(spec, answer) {
  const locked = new Set((spec.locked ?? []).map((r) => r.toUpperCase()))
  const cells = { ...spec.cells }
  const given = isObject(answer?.cells) ? answer.cells : {}
  for (const [ref, raw] of Object.entries(given).slice(0, 200)) {
    const key = ref.toUpperCase()
    const p = parseRef(key)
    if (!p || p.row >= spec.rows || p.col >= spec.cols || locked.has(key) || typeof raw !== 'string') continue
    cells[key] = raw.slice(0, MAX_CELL_TEXT)
  }
  return cells
}

function goalHolds(goal, cells, sheet, answer) {
  if (goal.type === 'chart') return normalizeRange(answer?.chart?.range) === normalizeRange(goal.range)
  const raw = cells[goal.cell.toUpperCase()]
  if (goal.type === 'formula') {
    const cell = parseCell(raw)
    if (cell.kind !== 'formula') return false
    let ast
    try { ast = parseFormula(cell.text) } catch { return false }
    if (isObject(sheet.valueOf(goal.cell.toUpperCase()))) return false
    const used = functionsUsed(ast)
    if (!(goal.functions ?? []).every((f) => used.has(f))) return false
    const refs = referencesOf(ast)
    return (goal.references ?? []).every((range) => {
      const [a, b] = range.toUpperCase().split(':')
      return expandRange(a, b ?? a).every((r) => refs.has(r))
    })
  }
  const value = sheet.valueOf(goal.cell.toUpperCase())
  if (typeof goal.equals === 'number') return typeof value === 'number' && Math.abs(value - goal.equals) <= (goal.tolerance ?? 1e-6)
  return typeof value === 'string' && normalizeLoose(value) === normalizeLoose(goal.equals)
}

export function check(spec, answer) {
  const cells = mergedCells(spec, answer)
  const sheet = evaluateSheet(cells, spec.rows, spec.cols)
  const goals = spec.goals.map((goal) => ({ label: goal.label, passed: goalHolds(goal, cells, sheet, answer) }))
  const right = goals.filter((g) => g.passed).length
  return result(right === goals.length, right / goals.length, { goals, errors: sheet.errors })
}

export function publicSpec(spec) {
  return {
    prompt: spec.prompt ?? '',
    rows: spec.rows,
    cols: spec.cols,
    cells: { ...spec.cells },
    locked: [...(spec.locked ?? [])],
    chart: spec.chart === true,
  }
}

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (!isInt(spec.rows) || spec.rows < 1 || spec.rows > 10) problems.push('spec.rows must be 1 to 10')
  if (!isInt(spec.cols) || spec.cols < 1 || spec.cols > 10) problems.push('spec.cols must be 1 to 10')
  if (!isObject(spec.cells)) problems.push('spec.cells must be an object')
  if (!Array.isArray(spec.goals) || spec.goals.length === 0) problems.push('spec.goals needs at least one goal (missing correct answer)')
  if (problems.length) return problems
  const inGrid = (ref) => {
    const p = parseRef(String(ref).toUpperCase())
    return Boolean(p) && p.row < spec.rows && p.col < spec.cols
  }
  for (const [ref, raw] of Object.entries(spec.cells)) {
    if (!inGrid(ref) || ref !== ref.toUpperCase()) problems.push(`cell ${ref} is outside the grid or not written in capitals`)
    if (typeof raw !== 'string' || raw.length > MAX_CELL_TEXT) problems.push(`cell ${ref} must be text of at most ${MAX_CELL_TEXT} characters`)
    else if (parseCell(raw).kind === 'formula') {
      try { parseFormula(raw) } catch { problems.push(`cell ${ref}: the formula "${raw}" cannot be read`) }
    }
  }
  for (const ref of spec.locked ?? []) if (!inGrid(ref)) problems.push(`locked cell ${ref} is outside the grid`)
  if (spec.chart !== undefined && typeof spec.chart !== 'boolean') problems.push('spec.chart must be true or false')
  const locked = new Set((spec.locked ?? []).map((r) => String(r).toUpperCase()))
  spec.goals.forEach((g, i) => {
    const where = `goal ${i + 1}`
    if (!isObject(g) || !GOAL_TYPES.includes(g.type)) return problems.push(`${where}: type must be one of ${GOAL_TYPES.join(', ')}`)
    onlyKeys(g, ['label', 'type', 'cell', 'equals', 'tolerance', 'functions', 'references', 'range'], where, problems)
    if (!isNonEmptyText(g.label)) problems.push(`${where}: label is required`)
    if (g.type === 'chart') {
      const range = normalizeRange(g.range)
      if (!range) problems.push(`${where}: range must look like B2:B6`)
      else if (!range.split(':').every(inGrid)) problems.push(`${where}: the range is outside the grid, so it can never be met`)
      if (spec.chart !== true) problems.push(`${where}: a chart goal needs "chart": true in the spec`)
      return
    }
    if (!inGrid(g.cell)) return problems.push(`${where}: cell ${g.cell} is outside the grid, so it can never be met`)
    if (g.type === 'value' && !(typeof g.equals === 'number' || isNonEmptyText(g.equals))) problems.push(`${where}: equals must be a number or text`)
    if (g.type === 'value' && g.equals === undefined) problems.push(`${where}: equals is missing`)
    if (g.tolerance !== undefined && !(typeof g.tolerance === 'number' && g.tolerance >= 0)) problems.push(`${where}: tolerance must be a number`)
    if (g.functions !== undefined && !(Array.isArray(g.functions) && g.functions.every((f) => FUNCTIONS.includes(f)))) problems.push(`${where}: functions must be a list from ${FUNCTIONS.join(', ')}`)
    if (g.references !== undefined && !(Array.isArray(g.references) && g.references.every((r) => normalizeRange(r) && r.toUpperCase().split(':').every(inGrid)))) problems.push(`${where}: references must be ranges inside the grid`)
    if (locked.has(String(g.cell).toUpperCase()) && g.type === 'formula' && parseCell(spec.cells[String(g.cell).toUpperCase()]).kind !== 'formula') problems.push(`${where}: the cell is locked and holds no formula, so it can never be met`)
    if (locked.has(String(g.cell).toUpperCase()) && g.type === 'value') {
      const sheet = evaluateSheet(spec.cells, spec.rows, spec.cols)
      const v = sheet.valueOf(String(g.cell).toUpperCase())
      const ok = typeof g.equals === 'number' ? typeof v === 'number' && Math.abs(v - g.equals) <= (g.tolerance ?? 1e-6) : typeof v === 'string' && normalizeLoose(v) === normalizeLoose(g.equals)
      // a locked formula can still change with the cells it reads; only a locked constant is final
      if (!ok && parseCell(spec.cells[String(g.cell).toUpperCase()]).kind !== 'formula') problems.push(`${where}: the cell is locked with a different value, so it can never be met`)
    }
  })
  if (isObject(solution) && isObject(solution.cells)) {
    for (const [ref, raw] of Object.entries(solution.cells)) if (!inGrid(ref) || typeof raw !== 'string') problems.push(`solution cell ${ref} is not usable`)
  }
  return problems
}
