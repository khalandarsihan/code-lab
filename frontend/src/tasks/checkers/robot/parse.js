// Python-like text -> AST. A parser for exactly the small language the robot understands (see ast.js), written by hand: it
// never evaluates anything. Everything else is rejected with a friendly message that names the line:
//   line 3: I don't know the word 'moev_forward'. Did you mean move_forward?
//
//   def turn_around():            for _ in range(4):           while not on_goal():       if front_is_clear():
//       turn_left()                   move_forward(2)              move_forward(1)            move_forward(1)
//       turn_left()                   turn_right()                                          elif on_item():
//                                                                                              pick_up()
//   steps = 0                     steps = steps + 1            wait()    pass               else:
//                                                                                              turn_left()
// Errors are { line, id, code, message, ... }. At most one syntax error is reported (fix it, then the next one shows).
import { COMMANDS, COMPARISONS, DIRECTIONS, MAX_INT, NAME, RESERVED, SENSES, checkTypes, emptyProgram } from './ast.js'

const MAX_LINES = 400
const MAX_LINE_LENGTH = 200
const MAX_DEPTH = 20

class ParseError extends Error {
  constructor(line, code, message, extra = {}) {
    super(message)
    this.info = { line, id: `L${line}`, code, message: `line ${line}: ${message}`, ...extra }
  }
}

const KEYWORDS = ['def', 'for', 'while', 'if', 'elif', 'else', 'pass', 'in', 'range', 'not', 'True', 'False', 'facing']
// Words that exist in Python but not in this small robot language: named so the message is not "I don't know".
const NOT_AVAILABLE = ['import', 'from', 'class', 'return', 'break', 'continue', 'lambda', 'global', 'print', 'input', 'eval', 'exec', 'open', 'try', 'with', 'and', 'or', 'del', 'assert', 'yield', 'None', 'is', 'async', 'await', 'raise']

/** Levenshtein distance, for "Did you mean ...?" */
export function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = tmp
    }
  }
  return row[b.length]
}

/** The closest known word to `word`, or null when nothing is close. */
export function suggest(word, known) {
  let best = null
  let bestScore = Infinity
  for (const k of known) {
    const d = distance(word.toLowerCase(), k.toLowerCase())
    if (d < bestScore) { best = k; bestScore = d }
  }
  const limit = Math.max(1, Math.min(3, Math.floor(word.length / 3)))
  return bestScore <= limit ? best : null
}

function tokenize(text, line) {
  const tokens = []
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === ' ' || ch === '\t') { i++; continue }
    if (ch === '#') break
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(i))[0]
      tokens.push({ t: 'name', v: m }); i += m.length; continue
    }
    if (/[0-9]/.test(ch)) {
      const m = /^[0-9]+/.exec(text.slice(i))[0]
      if (/^[A-Za-z_]/.test(text[i + m.length] ?? '')) throw new ParseError(line, 'bad_char', `"${m}${text[i + m.length]}" is not a number or a word I know.`)
      const v = Number(m)
      if (m.length > 7 || v > MAX_INT) throw new ParseError(line, 'bad_number', `The number ${m.slice(0, 12)} is too big. Use a number up to ${MAX_INT.toLocaleString('en')}.`)
      tokens.push({ t: 'int', v }); i += m.length; continue
    }
    if (ch === '"' || ch === "'") {
      const end = text.indexOf(ch, i + 1)
      if (end === -1) throw new ParseError(line, 'bad_string', 'A piece of text started with a quote mark but never ended.')
      tokens.push({ t: 'str', v: text.slice(i + 1, end) }); i = end + 1; continue
    }
    const two = text.slice(i, i + 2)
    if (['==', '!=', '<=', '>=', '+=', '-='].includes(two)) { tokens.push({ t: 'op', v: two }); i += 2; continue }
    if ('+-<>=():,'.includes(ch)) { tokens.push({ t: ch === '(' || ch === ')' || ch === ':' || ch === ',' ? ch : 'op', v: ch }); i++; continue }
    throw new ParseError(line, 'bad_char', `I don't understand the character "${ch}".`)
  }
  return tokens
}

const describe = (tok) => (!tok ? 'the end of the line' : tok.t === 'str' ? `"${tok.v}"` : String(tok.v))

class LineParser {
  constructor(tokens, line, functions) {
    this.tokens = tokens
    this.line = line
    this.i = 0
    this.functions = functions
  }
  peek(offset = 0) { return this.tokens[this.i + offset] }
  next() { return this.tokens[this.i++] }
  atEnd() { return this.i >= this.tokens.length }
  fail(code, message, extra) { throw new ParseError(this.line, code, message, extra) }
  is(t, v) { const tok = this.peek(); return tok && tok.t === t && (v === undefined || tok.v === v) }
  eat(t, v) { if (this.is(t, v)) return this.next(); return null }
  expect(t, v, what) {
    const tok = this.eat(t, v)
    if (!tok) this.fail('expected', `I expected ${what} here but found ${describe(this.peek())}.`)
    return tok
  }
  done() {
    const extra = this.peek()
    if (extra && extra.t === 'name' && NOT_AVAILABLE.includes(extra.v)) this.fail('not_available', `"${extra.v}" is not part of this robot language.`, { word: extra.v })
    if (!this.atEnd()) this.fail('extra', `I did not expect ${describe(this.peek())} here. Each line holds one command.`)
  }

  // expression := "not" expression | add [comparison add]
  expr() {
    if (this.is('name', 'not')) { this.next(); return { k: 'not', a: this.expr() } }
    const a = this.add()
    const tok = this.peek()
    if (tok && tok.t === 'op' && COMPARISONS.includes(tok.v)) {
      this.next()
      return { k: 'cmp', op: tok.v, a, b: this.add() }
    }
    if (tok && tok.t === 'op' && tok.v === '=') this.fail('use_double_equals', 'To compare two things use == (two equals signs). A single = sets a variable.')
    return a
  }
  add() {
    let left = this.primary()
    for (;;) {
      const tok = this.peek()
      if (tok && tok.t === 'op' && (tok.v === '+' || tok.v === '-')) { this.next(); left = { k: 'add', op: tok.v, a: left, b: this.primary() } } else return left
    }
  }
  primary() {
    const tok = this.next()
    if (!tok) this.fail('expected', 'I expected a value here but the line ended.')
    if (tok.t === 'int') return { k: 'int', v: tok.v }
    if (tok.t === '(') {
      const e = this.expr()
      this.expect(')', undefined, 'a closing bracket ")"')
      return e
    }
    if (tok.t === 'name') {
      const name = tok.v
      if (name === 'True' || name === 'False') return { k: 'bool', v: name === 'True' }
      if (name === 'facing') {
        this.expect('(', undefined, 'a bracket after facing')
        const dir = this.expect('str', undefined, 'a direction in quotes, like "north"')
        if (!DIRECTIONS.includes(dir.v)) this.fail('bad_direction', `"${dir.v}" is not a direction. Use "north", "east", "south" or "west".`)
        this.expect(')', undefined, 'a closing bracket ")"')
        return { k: 'facing', dir: dir.v }
      }
      if (SENSES.includes(name)) {
        this.expect('(', undefined, `brackets after ${name}, like ${name}()`)
        this.expect(')', undefined, 'a closing bracket ")"')
        return { k: 'sense', name }
      }
      if (NOT_AVAILABLE.includes(name)) this.fail('not_available', `"${name}" is not part of this robot language.`, { word: name })
      if (this.is('(')) this.fail('not_a_question', `${name}() is not a question I can ask here. The questions are ${SENSES.map((s) => `${s}()`).join(', ')} and facing("north").`)
      if (!NAME.test(name) || RESERVED.has(name) || KEYWORDS.includes(name)) this.fail('bad_name', `"${name}" cannot be used as a variable name.`)
      return { k: 'var', name }
    }
    return this.fail('expected', `I expected a value here but found ${describe(tok)}.`)
  }
}

function indentOf(raw, line) {
  let n = 0
  for (const ch of raw) {
    if (ch === ' ') n++
    else if (ch === '\t') n += 4
    else break
  }
  void line
  return n
}

/** @returns {{ program: object, errors: object[] }} */
export function parseText(source) {
  const program = emptyProgram()
  try {
    const text = String(source ?? '')
    const rawLines = text.replace(/\r\n?/g, '\n').split('\n')
    if (rawLines.length > MAX_LINES) throw new ParseError(MAX_LINES + 1, 'too_long', `The program is too long (the limit is ${MAX_LINES} lines).`)
    const lines = []
    rawLines.forEach((raw, idx) => {
      const line = idx + 1
      if (raw.length > MAX_LINE_LENGTH) throw new ParseError(line, 'too_long', `This line is too long (the limit is ${MAX_LINE_LENGTH} characters).`)
      const tokens = tokenize(raw, line)
      if (tokens.length) lines.push({ line, indent: indentOf(raw, line), tokens })
    })

    const parseBlock = (start, indent, depth, inFunction) => {
      if (depth > MAX_DEPTH) throw new ParseError(lines[start].line, 'too_deep', 'The program is nested too deeply.')
      const stmts = []
      let i = start
      while (i < lines.length) {
        const L = lines[i]
        if (L.indent < indent) break
        if (L.indent > indent) {
          const deeper = i > 0 && lines[i - 1].indent > indent
          throw new ParseError(L.line, deeper ? 'indent' : 'unexpected_indent', deeper ? 'The indentation does not line up with the lines above.' : 'This line is indented but the line above does not end with a colon ":".')
        }
        const p = new LineParser(L.tokens, L.line, program.functions)
        const head = p.peek()
        const id = `L${L.line}`
        const word = head.t === 'name' ? head.v : null
        const body = () => {
          const nextLine = lines[i + 1]
          if (!nextLine || nextLine.indent <= indent) throw new ParseError(L.line, 'expected_indent', 'After a line that ends with ":" the next line must be indented (pushed to the right).')
          const [inner, after] = parseBlock(i + 1, nextLine.indent, depth + 1, inFunction)
          i = after
          return inner
        }
        const colon = () => {
          p.expect(':', undefined, 'a colon ":" at the end of the line')
          p.done()
        }
        if (word === 'def') {
          if (indent !== 0) throw new ParseError(L.line, 'nested_def', 'A function must be defined at the left edge, not inside something else.')
          p.next()
          const nameTok = p.expect('name', undefined, 'the name of the function')
          const name = nameTok.v
          if (!NAME.test(name) || RESERVED.has(name) || KEYWORDS.includes(name)) p.fail('bad_name', `"${name}" cannot be the name of a function.`)
          p.expect('(', undefined, 'brackets "()" after the name')
          if (!p.is(')')) p.fail('no_parameters', 'Functions here do not take values: write def name():')
          p.next()
          colon()
          if (program.functions[name]) p.fail('duplicate_function', `The function "${name}" is already defined.`)
          program.functions[name] = { id, body: [] }
          const inner = body()
          program.functions[name].body = inner
          continue
        }
        if (word === 'for') {
          p.next()
          const v = p.expect('name', undefined, 'a name for the counter, like _ or i').v
          if (v !== '_' && (!NAME.test(v) || RESERVED.has(v) || KEYWORDS.includes(v))) p.fail('bad_name', `"${v}" cannot be used as a name.`)
          p.expect('name', 'in', 'the word "in"')
          const range = p.expect('name', undefined, 'range(...)')
          if (range.v !== 'range') p.fail('only_range', 'A "for" loop here can only count with range(...), like: for _ in range(4):')
          p.expect('(', undefined, 'a bracket after range')
          const count = p.expr()
          if (p.is(',')) p.fail('range_one_number', 'Use range with one number, like range(4).')
          p.expect(')', undefined, 'a closing bracket ")"')
          colon()
          const node = { op: 'repeat', id, count, body: [] }
          if (v !== '_') node.var = v
          node.body = body()
          stmts.push(node)
          continue
        }
        if (word === 'while') {
          p.next()
          const cond = p.expr()
          colon()
          // "repeat until X" is "while not X"
          const node = { op: 'repeat_until', id, cond: cond.k === 'not' ? cond.a : { k: 'not', a: cond }, body: [] }
          node.body = body()
          stmts.push(node)
          continue
        }
        if (word === 'if') {
          p.next()
          const cond = p.expr()
          colon()
          const node = { op: 'if', id, branches: [{ cond, body: [] }], orelse: null }
          node.branches[0].body = body()
          stmts.push(node)
          continue
        }
        if (word === 'elif' || word === 'else') {
          const last = stmts.at(-1)
          if (!last || last.op !== 'if' || last.orelse !== null) throw new ParseError(L.line, word === 'elif' ? 'elif_without_if' : 'else_without_if', `"${word}" must come straight after the lines of an "if" (lined up with it).`)
          p.next()
          if (word === 'elif') {
            const cond = p.expr()
            colon()
            last.branches.push({ cond, body: body() })
          } else {
            colon()
            last.orelse = body()
          }
          continue
        }
        if (word === 'pass') {
          p.next()
          p.done()
          i++
          continue
        }
        // A command, a call, or setting a variable.
        if (head.t !== 'name') p.fail('expected', `A line must start with a command, not ${describe(head)}.`)
        if (NOT_AVAILABLE.includes(word)) p.fail('not_available', `"${word}" is not part of this robot language.`, { word })
        const second = p.peek(1)
        if (second && second.t === 'op' && second.v === '=') {
          p.next(); p.next()
          if (!NAME.test(word) || RESERVED.has(word) || KEYWORDS.includes(word)) p.fail('bad_name', `"${word}" cannot be used as a variable name.`)
          const value = p.expr()
          p.done()
          stmts.push({ op: 'set', id, name: word, value })
          i++
          continue
        }
        if (second && second.t === 'op' && (second.v === '+=' || second.v === '-=')) p.fail('augmented', `Write it in full: ${word} = ${word} ${second.v[0]} 1`)
        if (SENSES.includes(word) || word === 'facing') p.fail('question_alone', `${word}() asks a question. Use it after "if" or "while", not on its own.`)
        if (KEYWORDS.includes(word)) p.fail('expected', `I did not expect "${word}" here.`)
        if (!second || second.t !== '(') p.fail('unknown_word', `I don't know the word "${word}".${hint(word, program, lines)}`, { word, suggestion: suggest(word, [...COMMANDS, ...SENSES, ...lines.filter((l) => l.tokens[0]?.v === 'def' && l.tokens[1]?.t === 'name').map((l) => l.tokens[1].v)]) })
        p.next(); p.next()
        const args = []
        if (!p.is(')')) {
          args.push(p.expr())
          if (p.is(',')) p.fail('one_value', `${word} takes one value at most.`)
        }
        p.expect(')', undefined, 'a closing bracket ")"')
        p.done()
        if (COMMANDS.includes(word)) {
          if (word === 'move_forward') {
            if (args.length !== 1) p.fail('needs_value', 'move_forward needs a number of steps, like move_forward(3).')
            stmts.push({ op: 'move_forward', id, n: args[0] })
          } else {
            if (args.length) p.fail('takes_nothing', `${word}() does not take a value. Write ${word}() with empty brackets.`)
            stmts.push({ op: word, id })
          }
        } else {
          stmts.push({ op: 'call', id, name: word, argc: args.length })
        }
        i++
      }
      return [stmts, i]
    }

    if (lines.length) {
      if (lines[0].indent !== 0) throw new ParseError(lines[0].line, 'indent', 'The first line must start at the left edge (no spaces before it).')
      const [main, end] = parseBlock(0, 0, 0, false)
      if (end < lines.length) throw new ParseError(lines[end].line, 'indent', 'The indentation does not line up with the lines above.')
      program.main = main
    }
  } catch (e) {
    if (e instanceof ParseError) return { program: emptyProgram(), errors: [e.info] }
    return { program: emptyProgram(), errors: [{ line: 1, id: 'L1', code: 'bad_program', message: 'line 1: this text could not be read.' }] }
  }
  // After the whole text is read: calls to words that are not functions, and yes/no versus number mix-ups.
  const errors = []
  const known = [...COMMANDS, ...Object.keys(program.functions)]
  const visit = (list) => {
    for (const s of list) {
      if (s.op === 'call') {
        const line = Number(s.id.slice(1))
        if (!program.functions[s.name]) {
          const guess = suggest(s.name, known)
          errors.push({ line, id: s.id, code: 'unknown_word', word: s.name, suggestion: guess, message: `line ${line}: I don't know the word '${s.name}'.${guess ? ` Did you mean ${guess}?` : ''}` })
        } else if (s.argc > 0) errors.push({ line, id: s.id, code: 'no_parameters', message: `line ${line}: ${s.name}() does not take a value.` })
        delete s.argc
      }
      if (s.op === 'repeat' || s.op === 'repeat_until') visit(s.body)
      if (s.op === 'if') { s.branches.forEach((b) => visit(b.body)); if (s.orelse) visit(s.orelse) }
    }
  }
  visit(program.main)
  for (const f of Object.values(program.functions)) visit(f.body)
  if (errors.length === 0) {
    for (const e of checkTypes(program)) errors.push({ ...e, line: Number(String(e.id).slice(1)) || 0, message: `line ${Number(String(e.id).slice(1)) || 0}: ${e.message}` })
  }
  return { program: errors.length ? emptyProgram() : program, errors: errors.sort((a, b) => a.line - b.line).slice(0, 10) }
}

function hint(word, program, lines) {
  const defined = lines.filter((l) => l.tokens[0]?.v === 'def' && l.tokens[1]?.t === 'name').map((l) => l.tokens[1].v)
  const guess = suggest(word, [...COMMANDS, ...SENSES, ...defined, ...KEYWORDS.filter((k) => k !== 'in')])
  return guess ? ` Did you mean ${guess}?` : ''
}
