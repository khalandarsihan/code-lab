// A small, safe formula engine for the spreadsheet task. It is a hand-written tokenizer and recursive-descent parser:
// numbers, + - * / ( ), cell references (A1), ranges (A1:B3) and the functions SUM, AVERAGE, MIN, MAX, COUNT.
// It never runs the text as code: there is no eval and no Function constructor anywhere in this file.

export const FUNCTIONS = ['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT']
export const LIMITS = { formula: 200, depth: 30, cells: 100 }

export class FormulaError extends Error {
  constructor(code) {
    super(code)
    this.code = code // '#ERR!' (cannot be read), '#VALUE!', '#REF!', '#DIV/0!', '#CIRC!'
  }
}

// ---- tokenizer -----------------------------------------------------------------------------------------
function tokenize(src) {
  const tokens = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (c === ' ') { i++; continue }
    if (/[0-9.]/.test(c)) {
      const m = /^(?:\d+\.?\d*|\.\d+)/.exec(src.slice(i))
      if (!m) throw new FormulaError('#ERR!')
      tokens.push({ t: 'num', v: Number(m[0]) })
      i += m[0].length
      continue
    }
    if (/[A-Za-z]/.test(c)) {
      const m = /^[A-Za-z]+\d*/.exec(src.slice(i))
      tokens.push({ t: 'word', v: m[0].toUpperCase() })
      i += m[0].length
      continue
    }
    if ('+-*/(),:'.includes(c)) { tokens.push({ t: c }); i++; continue }
    throw new FormulaError('#ERR!')
  }
  return tokens
}

// ---- parser (precedence: unary minus, then * /, then + -) ------------------------------------------------
const REF = /^([A-Z])(\d{1,2})$/

/** Parses "=..." text (the leading "=" is optional here). Returns an AST. Throws FormulaError('#ERR!') when it cannot be read. */
export function parseFormula(source) {
  const text = String(source ?? '').replace(/^\s*=/, '')
  if (text.length > LIMITS.formula || text.trim() === '') throw new FormulaError('#ERR!')
  const tokens = tokenize(text)
  let pos = 0
  const peek = () => tokens[pos]
  const take = (type) => (peek()?.t === type ? tokens[pos++] : null)
  const need = (type) => {
    if (!take(type)) throw new FormulaError('#ERR!')
  }

  function expr(depth) {
    if (depth > LIMITS.depth) throw new FormulaError('#ERR!')
    let left = term(depth)
    for (let op; (op = take('+') ?? take('-')); ) left = { k: 'bin', op: op.t, l: left, r: term(depth) }
    return left
  }
  function term(depth) {
    let left = unary(depth)
    for (let op; (op = take('*') ?? take('/')); ) left = { k: 'bin', op: op.t, l: left, r: unary(depth) }
    return left
  }
  function unary(depth) {
    if (depth > LIMITS.depth) throw new FormulaError('#ERR!')
    if (take('-')) return { k: 'neg', v: unary(depth + 1) }
    if (take('+')) return unary(depth + 1)
    return primary(depth)
  }
  function primary(depth) {
    const tok = take('num') ?? take('word') ?? null
    if (tok?.t === 'num') return { k: 'num', v: tok.v }
    if (tok?.t === 'word') {
      if (take('(')) {
        if (!FUNCTIONS.includes(tok.v)) throw new FormulaError('#ERR!')
        const args = []
        if (!take(')')) {
          args.push(expr(depth + 1))
          while (take(',')) args.push(expr(depth + 1))
          need(')')
        }
        return { k: 'call', name: tok.v, args }
      }
      if (!REF.test(tok.v)) throw new FormulaError('#ERR!')
      if (take(':')) {
        const end = take('word')
        if (!end || !REF.test(end.v)) throw new FormulaError('#ERR!')
        return { k: 'range', from: tok.v, to: end.v }
      }
      return { k: 'ref', ref: tok.v }
    }
    if (take('(')) {
      const inner = expr(depth + 1)
      need(')')
      return inner
    }
    throw new FormulaError('#ERR!')
  }

  const ast = expr(0)
  if (pos !== tokens.length) throw new FormulaError('#ERR!')
  return ast
}

// ---- looking inside a parsed formula ----------------------------------------------------------------------
export function functionsUsed(ast, out = new Set()) {
  if (ast.k === 'call') { out.add(ast.name); ast.args.forEach((a) => functionsUsed(a, out)) }
  else if (ast.k === 'bin') { functionsUsed(ast.l, out); functionsUsed(ast.r, out) }
  else if (ast.k === 'neg') functionsUsed(ast.v, out)
  return out
}

export function referencesOf(ast, out = new Set()) {
  if (ast.k === 'ref') out.add(ast.ref)
  else if (ast.k === 'range') for (const r of expandRange(ast.from, ast.to)) out.add(r)
  else if (ast.k === 'call') ast.args.forEach((a) => referencesOf(a, out))
  else if (ast.k === 'bin') { referencesOf(ast.l, out); referencesOf(ast.r, out) }
  else if (ast.k === 'neg') referencesOf(ast.v, out)
  return out
}

// ---- cells --------------------------------------------------------------------------------------------------
export const colName = (index) => String.fromCharCode(65 + index)
export const refOf = (row, col) => `${colName(col)}${row + 1}`
export function parseRef(ref) {
  const m = REF.exec(String(ref).toUpperCase())
  return m ? { col: m[1].charCodeAt(0) - 65, row: Number(m[2]) - 1 } : null
}

/** Every cell of a range, row by row. A range written backwards (B3:A1) is read the right way round. */
export function expandRange(from, to) {
  const a = parseRef(from)
  const b = parseRef(to)
  if (!a || !b) return []
  const out = []
  for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r++) {
    for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c++) out.push(refOf(r, c))
  }
  return out
}

/** "a1:b3" -> "A1:B3" (one cell "a1" -> "A1"), or null when it is not a range of cells. */
export function normalizeRange(text) {
  const parts = String(text ?? '').trim().toUpperCase().split(':')
  if (parts.length > 2 || !parts.every((p) => parseRef(p))) return null
  return parts.length === 1 ? parts[0] : `${parts[0]}:${parts[1]}`
}

/** What typing `raw` into a cell means: a formula, a number, text, or nothing. */
export function parseCell(raw) {
  const text = String(raw ?? '')
  const trimmed = text.trim()
  if (trimmed === '') return { kind: 'empty' }
  if (trimmed.startsWith('=')) return { kind: 'formula', text: trimmed }
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) return { kind: 'number', value: Number(trimmed) }
  return { kind: 'text', value: text }
}

/**
 * Works out every cell of a sheet. `cells` maps "A1" to the text typed in; `rows` x `cols` is the grid (up to 10 x 10).
 * Returns { values, errors }: values["B2"] is a number, a text, or { error: "#DIV/0!" } (never throws).
 */
export function evaluateSheet(cells, rows = 10, cols = 10) {
  const inGrid = (ref) => {
    const p = parseRef(ref)
    return Boolean(p) && p.row < rows && p.col < cols
  }
  const parsed = new Map()
  const values = new Map()
  const busy = new Set()

  const cellValue = (ref) => {
    if (!inGrid(ref)) throw new FormulaError('#REF!')
    if (values.has(ref)) return values.get(ref)
    if (busy.has(ref)) throw new FormulaError('#CIRC!')
    const raw = cells[ref]
    const cell = parseCell(raw)
    let value
    if (cell.kind === 'empty') value = null
    else if (cell.kind === 'number') value = cell.value
    else if (cell.kind === 'text') value = cell.value
    else {
      busy.add(ref)
      try {
        if (!parsed.has(ref)) parsed.set(ref, parseFormula(cell.text))
        value = evaluate(parsed.get(ref))
      } catch (e) {
        value = { error: e instanceof FormulaError ? e.code : '#ERR!' }
      } finally {
        busy.delete(ref)
      }
    }
    values.set(ref, value)
    return value
  }

  const isErr = (v) => v !== null && typeof v === 'object'
  // In arithmetic an empty cell is 0 and a text cell is #VALUE!; an error travels on.
  const arith = (v) => {
    if (isErr(v)) throw new FormulaError(v.error)
    if (v === null) return 0
    if (typeof v !== 'number') throw new FormulaError('#VALUE!')
    return v
  }

  function numbersIn(arg) {
    // Functions use only the numbers in a range; text and blanks are skipped. A directly typed value must be a number.
    if (arg.k === 'range') {
      const out = []
      for (const ref of expandRange(arg.from, arg.to)) {
        const v = cellValue(ref)
        if (isErr(v)) throw new FormulaError(v.error)
        if (typeof v === 'number') out.push(v)
      }
      return out
    }
    if (arg.k === 'ref') {
      const v = cellValue(arg.ref)
      if (isErr(v)) throw new FormulaError(v.error)
      return typeof v === 'number' ? [v] : []
    }
    return [evaluate(arg)]
  }

  function evaluate(ast) {
    switch (ast.k) {
      case 'num': return ast.v
      case 'neg': return -arith(evaluate(ast.v))
      case 'ref': {
        const v = cellValue(ast.ref)
        if (isErr(v)) throw new FormulaError(v.error)
        return v === null ? 0 : v
      }
      case 'range': throw new FormulaError('#VALUE!') // a range only makes sense inside a function
      case 'bin': {
        const l = arith(evaluate(ast.l))
        const r = arith(evaluate(ast.r))
        if (ast.op === '+') return l + r
        if (ast.op === '-') return l - r
        if (ast.op === '*') return l * r
        if (r === 0) throw new FormulaError('#DIV/0!')
        return l / r
      }
      case 'call': {
        const nums = ast.args.flatMap(numbersIn)
        if (ast.name === 'COUNT') return nums.length
        if (ast.name === 'SUM') return nums.reduce((a, b) => a + b, 0)
        if (ast.name === 'AVERAGE') {
          if (nums.length === 0) throw new FormulaError('#DIV/0!')
          return nums.reduce((a, b) => a + b, 0) / nums.length
        }
        if (nums.length === 0) return 0
        return ast.name === 'MIN' ? Math.min(...nums) : Math.max(...nums)
      }
      default: throw new FormulaError('#ERR!')
    }
  }

  const out = {}
  const errors = []
  for (const ref of Object.keys(cells)) {
    if (!inGrid(ref)) continue
    const v = cellValue(ref)
    if (v !== null) out[ref] = v
    if (isErr(v)) errors.push(ref)
  }
  return { values: out, errors, valueOf: (ref) => (inGrid(ref) ? cellValue(ref) : { error: '#REF!' }) }
}

/** A value as the grid shows it: numbers rounded to 10 significant digits, errors as their code, blanks as "". */
export function displayValue(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') return value.error
  if (typeof value === 'number') return String(Number.parseFloat(value.toPrecision(10)))
  return String(value)
}
