// Trace tables: run a SHORT program (the same Python-like language as the control programs, but only assignments, if, for and while)
// and record the value of every variable after each step. A "step" is one assignment: `x = 3`, or the counter of a `for` loop being
// set at the start of a trip. The expected table of a trace_table task is computed here from the program, never typed by an author.
//
//   traceProgram(program, inputs) -> { ok, rows: [{ line, values }], vars: [names in first-assignment order], problem? }
//   values: { name: number | boolean }   (only the variables that have been given a value by then)
import { MAX_NUMBER } from './ast.js'

export const MAX_ROWS = 30
export const MAX_COLUMNS = 6
const MAX_WORK = 5000 // expressions and statements, so a loop that never ends is stopped quickly

class Problem extends Error {}

/** A variable's value as text in the table: whole numbers as they are, other numbers to at most 6 decimals, True / False. */
export function formatValue(v) {
  if (typeof v === 'boolean') return v ? 'True' : 'False'
  const r = Math.round(v * 1e6) / 1e6
  return String(Object.is(r, -0) ? 0 : r)
}

/** Is what a student typed the same value as the expected one? Numbers by value (5 = 5.0), True / False in any case. */
export function sameValue(typed, expected) {
  const t = String(typed ?? '').trim()
  if (expected === undefined) return t === ''
  if (typeof expected === 'boolean') return t.toLowerCase() === (expected ? 'true' : 'false')
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(t)) return false
  return Math.abs(Number(t) - expected) < 1e-6
}

export function traceProgram(program, inputs = {}) {
  const vars = new Map()
  const order = []
  const rows = []
  let work = 0
  try {
    const give = (name, value) => {
      if (!vars.has(name)) order.push(name)
      vars.set(name, value)
    }
    for (const [name, value] of Object.entries(inputs)) give(name, value)
    const tick = () => { if (++work > MAX_WORK) throw new Problem('The program runs for too long: it may never stop.') }
    const num = (v, what) => { if (typeof v !== 'number') throw new Problem(`${what} needs a number.`); return v }
    const bool = (v, what) => { if (typeof v !== 'boolean') throw new Problem(`${what} needs a yes/no value.`); return v }
    const evaluate = (e) => {
      tick()
      switch (e.k) {
        case 'num': case 'bool': return e.v
        case 'var':
          if (!vars.has(e.name)) throw new Problem(`The variable "${e.name}" is used before it has a value.`)
          return vars.get(e.name)
        case 'neg': return -num(evaluate(e.a), 'A minus sign')
        case 'not': return !bool(evaluate(e.a), '"not"')
        case 'logic': {
          const a = bool(evaluate(e.a), `"${e.op}"`)
          return e.op === 'and' ? a && bool(evaluate(e.b), '"and"') : a || bool(evaluate(e.b), '"or"')
        }
        case 'cmp': {
          const a = num(evaluate(e.a), 'A comparison')
          const b = num(evaluate(e.b), 'A comparison')
          return e.op === '==' ? a === b : e.op === '!=' ? a !== b : e.op === '<' ? a < b : e.op === '<=' ? a <= b : e.op === '>' ? a > b : a >= b
        }
        case 'bin': {
          const a = num(evaluate(e.a), 'Arithmetic')
          const b = num(evaluate(e.b), 'Arithmetic')
          if (e.op === '+') return a + b
          if (e.op === '-') return a - b
          if (e.op === '*') return Math.max(-MAX_NUMBER * 1000, Math.min(MAX_NUMBER * 1000, a * b))
          if (b === 0) throw new Problem('The program divides by zero.')
          return e.op === '/' ? a / b : e.op === '//' ? Math.floor(a / b) : a - b * Math.floor(a / b)
        }
        case 'fn': {
          const args = e.args.map((a) => num(evaluate(a), `${e.name}()`))
          if (e.name === 'abs') return Math.abs(args[0])
          if (e.name === 'min') return Math.min(...args)
          if (e.name === 'max') return Math.max(...args)
          return Math.max(Math.min(args[1], args[2]), Math.min(Math.max(args[1], args[2]), args[0]))
        }
        default: throw new Problem('A trace table program can only use numbers, yes/no values, variables and arithmetic.')
      }
    }
    const row = (line) => {
      if (rows.length >= MAX_ROWS) throw new Problem(`The trace has more than ${MAX_ROWS} steps. Use a shorter program.`)
      rows.push({ line, values: Object.fromEntries(vars) })
    }
    const lineOf = (id) => Number(String(id).slice(1)) || 0
    const run = (list, depth) => {
      if (depth > 12) throw new Problem('Functions call each other too deeply.')
      for (const s of list) {
        tick()
        switch (s.op) {
          case 'set': give(s.name, evaluate(s.value)); row(lineOf(s.id)); break
          case 'if': {
            let done = false
            for (const b of s.branches) if (bool(evaluate(b.cond), '"if"')) { run(b.body, depth); done = true; break }
            if (!done && s.orelse) run(s.orelse, depth)
            break
          }
          case 'repeat': {
            const n = Math.floor(num(evaluate(s.count), 'range'))
            if (n < 0 || n > MAX_ROWS) throw new Problem(`A loop of ${n} trips is too long for a trace table.`)
            for (let i = 0; i < n; i++) {
              if (s.var) { give(s.var, i); row(lineOf(s.id)) }
              run(s.body, depth)
            }
            break
          }
          case 'repeat_until':
            while (!bool(evaluate(s.cond), '"while"')) run(s.body, depth)
            break
          case 'call': {
            const fn = program.functions[s.name]
            if (!fn) throw new Problem(`There is no function called "${s.name}".`)
            run(fn.body, depth + 1)
            break
          }
          default: throw new Problem(`"${s.op}" cannot be used in a trace table program: use assignments, if, for and while.`)
        }
      }
    }
    run(program.main, 0)
    return { ok: true, rows, vars: order }
  } catch (e) {
    if (e instanceof Problem) return { ok: false, rows, vars: order, problem: e.message }
    return { ok: false, rows, vars: order, problem: 'This program could not be traced.' }
  }
}
