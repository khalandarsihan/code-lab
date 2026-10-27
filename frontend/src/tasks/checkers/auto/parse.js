// Python-like text -> automation AST. A parser for exactly the small language a control program understands (see ast.js),
// written by hand: it never evaluates anything. Everything else is rejected with a friendly message that names the line:
//   line 3: I don't know the word 'turn_onn'. Did you mean turn_on?
//
//   while True:                               every(60):                         heating = False
//       t = read_sensor("temperature")            turn_on("pump")                if t < 22:
//       if t < 22:                                wait(5)                            heating = True
//           turn_on("heater")                     turn_off("pump")           set_level("fan", 60)
//       else:                                 set_state("ns_light", "green")     if hour() > 18 or read_sensor("dark"):
//           turn_off("heater")
//
// Errors are { line, id, code, message, ... }. At most one syntax error is reported (fix it, then the next one shows).
import { CLOCKS, COMMANDS, COMPARISONS, FUNCTIONS, MAX_LITERAL, MAX_STRING, NAME, RESERVED, THING, checkTypes, emptyProgram } from './ast.js'
import { suggest } from '../robot/parse.js'

const MAX_LINES = 400
const MAX_LINE_LENGTH = 200
const MAX_DEPTH = 20

class ParseError extends Error {
  constructor(line, code, message, extra = {}) {
    super(message)
    this.info = { line, id: `L${line}`, code, message: `line ${line}: ${message}`, ...extra }
  }
}

const KEYWORDS = ['def', 'for', 'while', 'if', 'elif', 'else', 'pass', 'in', 'range', 'not', 'and', 'or', 'True', 'False', 'every']
const NOT_AVAILABLE = ['import', 'from', 'class', 'return', 'break', 'continue', 'lambda', 'global', 'print', 'input', 'eval', 'exec', 'open', 'try', 'with', 'del', 'assert', 'yield', 'None', 'is', 'async', 'await', 'raise', 'sleep', 'time']
// What each command takes, in order: "s" is a name in quotes, "n" is a number (or a value worked out).
const SHAPE = { turn_on: 's', turn_off: 's', set_level: 'sn', set_state: 'ss', wait: 'n' }
const ARG_HINT = {
  turn_on: 'turn_on needs the name of a machine in quotes, like turn_on("heater").',
  turn_off: 'turn_off needs the name of a machine in quotes, like turn_off("heater").',
  set_level: 'set_level needs a machine name in quotes and a level from 0 to 100, like set_level("fan", 60).',
  set_state: 'set_state needs a machine name and a state, both in quotes, like set_state("ns_light", "green").',
  wait: 'wait needs the seconds to wait, like wait(10).',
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
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(text[i + 1] ?? ''))) {
      const m = /^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)/.exec(text.slice(i))[0]
      if (/^[A-Za-z_.]/.test(text[i + m.length] ?? '')) throw new ParseError(line, 'bad_char', `"${m}${text[i + m.length]}" is not a number or a word I know.`)
      const v = Number(m)
      if (v > MAX_LITERAL) throw new ParseError(line, 'bad_number', `The number ${m.slice(0, 12)} is too big. Use a number up to ${MAX_LITERAL.toLocaleString('en')}.`)
      tokens.push({ t: 'num', v }); i += m.length; continue
    }
    const two = text.slice(i, i + 2)
    if (['==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '//'].includes(two)) { tokens.push({ t: 'op', v: two }); i += 2; continue }
    if ('+-*/%<>='.includes(ch)) { tokens.push({ t: 'op', v: ch }); i++; continue }
    if (ch === '"' || ch === "'") {
      const end = text.indexOf(ch, i + 1)
      if (end < 0) throw new ParseError(line, 'bad_text', 'This text in quotes has no closing quote.')
      const v = text.slice(i + 1, end)
      if (v.length > MAX_STRING) throw new ParseError(line, 'bad_text', `A name in quotes can have at most ${MAX_STRING} letters.`)
      tokens.push({ t: 'str', v }); i = end + 1; continue
    }
    if ('():,'.includes(ch)) { tokens.push({ t: ch, v: ch }); i++; continue }
    throw new ParseError(line, 'bad_char', `I don't understand the character "${ch}".`)
  }
  return tokens
}

const describe = (tok) => (!tok ? 'the end of the line' : String(tok.v))

class LineParser {
  constructor(tokens, line) {
    this.tokens = tokens
    this.line = line
    this.i = 0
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
    if (extra && extra.t === 'name' && NOT_AVAILABLE.includes(extra.v)) this.fail('not_available', `"${extra.v}" is not part of this control language.`, { word: extra.v })
    if (!this.atEnd()) this.fail('extra', `I did not expect ${describe(this.peek())} here. Each line holds one command.`)
  }

  // or := and ("or" and)*       and := not ("and" not)*       not := "not" not | comparison
  expr() {
    let left = this.andExpr()
    while (this.is('name', 'or')) { this.next(); left = { k: 'logic', op: 'or', a: left, b: this.andExpr() } }
    return left
  }
  andExpr() {
    let left = this.notExpr()
    while (this.is('name', 'and')) { this.next(); left = { k: 'logic', op: 'and', a: left, b: this.notExpr() } }
    return left
  }
  notExpr() {
    if (this.is('name', 'not')) { this.next(); return { k: 'not', a: this.notExpr() } }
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
    let left = this.mul()
    for (;;) {
      const tok = this.peek()
      if (tok && tok.t === 'op' && (tok.v === '+' || tok.v === '-')) { this.next(); left = { k: 'bin', op: tok.v, a: left, b: this.mul() } } else return left
    }
  }
  mul() {
    let left = this.unary()
    for (;;) {
      const tok = this.peek()
      if (tok && tok.t === 'op' && (tok.v === '*' || tok.v === '/' || tok.v === '%' || tok.v === '//')) { this.next(); left = { k: 'bin', op: tok.v, a: left, b: this.unary() } } else return left
    }
  }
  unary() {
    if (this.is('op', '-')) {
      this.next()
      const a = this.unary()
      return a.k === 'num' ? { k: 'num', v: -a.v } : { k: 'neg', a } // -5 is the number -5
    }
    return this.primary()
  }
  primary() {
    const tok = this.next()
    if (!tok) this.fail('expected', 'I expected a value here but the line ended.')
    if (tok.t === 'num') return { k: 'num', v: tok.v }
    if (tok.t === '(') {
      const e = this.expr()
      this.expect(')', undefined, 'a closing bracket ")"')
      return e
    }
    if (tok.t === 'name') {
      const name = tok.v
      if (name === 'True' || name === 'False') return { k: 'bool', v: name === 'True' }
      if (name === 'read_sensor') {
        this.expect('(', undefined, 'a bracket after read_sensor, like read_sensor("temperature")')
        const sensor = this.thing('the name of a sensor in quotes, like read_sensor("temperature")')
        this.expect(')', undefined, 'a closing bracket ")"')
        return { k: 'sense', name: sensor }
      }
      if (CLOCKS.includes(name)) {
        this.expect('(', undefined, `brackets after ${name}, like ${name}()`)
        this.expect(')', undefined, 'a closing bracket ")"')
        return { k: 'clock', name }
      }
      if (Object.hasOwn(FUNCTIONS, name)) {
        this.expect('(', undefined, `a bracket after ${name}`)
        const args = [this.expr()]
        while (this.eat(',')) args.push(this.expr())
        this.expect(')', undefined, 'a closing bracket ")"')
        if (args.length !== FUNCTIONS[name]) this.fail('arg_count', `${name} needs ${FUNCTIONS[name]} value${FUNCTIONS[name] === 1 ? '' : 's'}${name === 'clamp' ? ', like clamp(x, 0, 100)' : ''}.`)
        return { k: 'fn', name, args }
      }
      if (NOT_AVAILABLE.includes(name)) this.fail('not_available', `"${name}" is not part of this control language.`, { word: name })
      if (this.is('(')) this.fail('not_a_reading', `${name}() is not a reading I know. Read a sensor with read_sensor("name"), or use hour() or elapsed().`)
      if (!NAME.test(name) || RESERVED.has(name) || KEYWORDS.includes(name)) this.fail('bad_name', `"${name}" cannot be used as a variable name.`)
      return { k: 'var', name }
    }
    if (tok.t === 'str') this.fail('text_here', 'Text in quotes is only used for names, like read_sensor("temperature") or turn_on("heater").')
    return this.fail('expected', `I expected a value here but found ${describe(tok)}.`)
  }
  /** A name in quotes: a sensor, a machine or a state. */
  thing(what) {
    const tok = this.eat('str')
    if (!tok) this.fail('expected_name', `I expected ${what} here but found ${describe(this.peek())}.`)
    if (!THING.test(tok.v)) this.fail('bad_thing', `"${tok.v}" is not a name I can use: names are small letters, digits and _, starting with a letter.`)
    return tok.v
  }
}

function indentOf(raw) {
  let n = 0
  for (const ch of raw) {
    if (ch === ' ') n++
    else if (ch === '\t') n += 4
    else break
  }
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
      if (tokens.length) lines.push({ line, indent: indentOf(raw), tokens })
    })

    const parseBlock = (start, indent, depth) => {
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
        const p = new LineParser(L.tokens, L.line)
        const head = p.peek()
        const id = `L${L.line}`
        const word = head.t === 'name' ? head.v : null
        const body = () => {
          const nextLine = lines[i + 1]
          if (!nextLine || nextLine.indent <= indent) throw new ParseError(L.line, 'expected_indent', 'After a line that ends with ":" the next line must be indented (pushed to the right).')
          const [inner, after] = parseBlock(i + 1, nextLine.indent, depth + 1)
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
          const name = p.expect('name', undefined, 'the name of the function').v
          if (!NAME.test(name) || RESERVED.has(name) || KEYWORDS.includes(name)) p.fail('bad_name', `"${name}" cannot be the name of a function.`)
          p.expect('(', undefined, 'brackets "()" after the name')
          if (!p.is(')')) p.fail('no_parameters', 'Functions here do not take values: write def name():')
          p.next()
          colon()
          if (program.functions[name]) p.fail('duplicate_function', `The function "${name}" is already defined.`)
          program.functions[name] = { id, body: [] }
          program.functions[name].body = body()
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
          // "while True" never ends by itself (the run ends at the time limit); "repeat until X" is "while not X"
          const node = cond.k === 'bool' && cond.v ? { op: 'forever', id, body: [] } : { op: 'repeat_until', id, cond: cond.k === 'not' ? cond.a : { k: 'not', a: cond }, body: [] }
          node.body = body()
          stmts.push(node)
          continue
        }
        if (word === 'every') {
          p.next()
          p.expect('(', undefined, 'a bracket after every, like every(60):')
          const secs = p.expr()
          p.expect(')', undefined, 'a closing bracket ")"')
          colon()
          const node = { op: 'every', id, secs, body: [] }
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
        if (NOT_AVAILABLE.includes(word)) p.fail('not_available', `"${word}" is not part of this control language.`, { word })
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
        if (second && second.t === 'op' && ['+=', '-=', '*=', '/='].includes(second.v)) p.fail('augmented', `Write it in full: ${word} = ${word} ${second.v[0]} 1`)
        if (word === 'read_sensor' || CLOCKS.includes(word) || Object.hasOwn(FUNCTIONS, word)) p.fail('reading_alone', `${word}() gives a value. Use it inside a command or after "if" or "while", not on its own.`)
        if (KEYWORDS.includes(word)) p.fail('expected', `I did not expect "${word}" here.`)
        if (!second || second.t !== '(') p.fail('unknown_word', `I don't know the word "${word}".${hint(word, lines)}`, { word, suggestion: suggest(word, knownWords(lines)) })
        p.next(); p.next()
        const args = []
        if (!p.is(')')) {
          const one = () => (p.is('str') ? { text: p.thing('a name in quotes') } : p.expr())
          args.push(one())
          while (p.eat(',')) args.push(one())
        }
        p.expect(')', undefined, 'a closing bracket ")"')
        p.done()
        if (COMMANDS.includes(word)) {
          const shape = SHAPE[word]
          const ok = args.length === shape.length && [...shape].every((c, k) => (c === 's' ? args[k].text !== undefined : args[k].text === undefined))
          if (!ok) p.fail('arg_count', ARG_HINT[word])
          if (word === 'turn_on' || word === 'turn_off') stmts.push({ op: word, id, actuator: args[0].text })
          else if (word === 'set_level') stmts.push({ op: word, id, actuator: args[0].text, level: args[1] })
          else if (word === 'set_state') stmts.push({ op: word, id, actuator: args[0].text, state: args[1].text })
          else stmts.push({ op: 'wait', id, secs: args[0] })
        } else {
          stmts.push({ op: 'call', id, name: word, argc: args.length })
        }
        i++
      }
      return [stmts, i]
    }

    if (lines.length) {
      if (lines[0].indent !== 0) throw new ParseError(lines[0].line, 'indent', 'The first line must start at the left edge (no spaces before it).')
      const [main, end] = parseBlock(0, 0, 0)
      if (end < lines.length) throw new ParseError(lines[end].line, 'indent', 'The indentation does not line up with the lines above.')
      program.main = main
    }
  } catch (e) {
    if (e instanceof ParseError) return { program: emptyProgram(), errors: [e.info], warnings: [] }
    return { program: emptyProgram(), errors: [{ line: 1, id: 'L1', code: 'bad_program', message: 'line 1: this text could not be read.' }], warnings: [] }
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
      if (s.op === 'repeat' || s.op === 'repeat_until' || s.op === 'forever' || s.op === 'every') visit(s.body)
      if (s.op === 'if') { s.branches.forEach((b) => visit(b.body)); if (s.orelse) visit(s.orelse) }
    }
  }
  visit(program.main)
  for (const f of Object.values(program.functions)) visit(f.body)
  if (errors.length === 0) {
    for (const e of checkTypes(program)) errors.push({ ...e, line: Number(String(e.id).slice(1)) || 0, message: `line ${Number(String(e.id).slice(1)) || 0}: ${e.message}` })
  }
  return { program: errors.length ? emptyProgram() : program, errors: errors.sort((a, b) => a.line - b.line).slice(0, 10), warnings: [] }
}

const knownWords = (lines) => [...COMMANDS, 'read_sensor', 'every', ...CLOCKS, ...Object.keys(FUNCTIONS), ...lines.filter((l) => l.tokens[0]?.v === 'def' && l.tokens[1]?.t === 'name').map((l) => l.tokens[1].v)]

function hint(word, lines) {
  const guess = suggest(word, [...knownWords(lines), ...KEYWORDS.filter((k) => k !== 'in')])
  return guess ? ` Did you mean ${guess}?` : ''
}
