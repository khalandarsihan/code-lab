// Automation AST -> Python-like text (the "Show as Python" panel and the teacher's view). The parser (parse.js) reads this text
// back to the same AST, so blocks, text and the engine always agree.
const INDENT = '    '

/** Binding strength, so brackets are only written where they are needed. */
const PREC = { or: 1, and: 2, not: 3, cmp: 4, add: 5, mul: 6, neg: 7, atom: 9 }
function prec(e) {
  switch (e.k) {
    case 'logic': return PREC[e.op]
    case 'not': return PREC.not
    case 'cmp': return PREC.cmp
    case 'bin': return e.op === '+' || e.op === '-' ? PREC.add : PREC.mul
    case 'neg': return PREC.neg
    case 'num': return e.v < 0 ? PREC.neg : PREC.atom
    default: return PREC.atom
  }
}

export const printNumber = (v) => {
  const r = Math.round(v * 1e6) / 1e6
  return String(Object.is(r, -0) ? 0 : r)
}

/** `min` is the weakest binding the surrounding text can take without brackets. */
export function printExpr(e, min = 0) {
  const text = raw(e)
  return prec(e) < min ? `(${text})` : text
}
function raw(e) {
  switch (e.k) {
    case 'num': return printNumber(e.v)
    case 'bool': return e.v ? 'True' : 'False'
    case 'var': return e.name
    case 'sense': return `read_sensor(${JSON.stringify(e.name)})`
    case 'clock': return `${e.name}()`
    case 'neg': return `-${printExpr(e.a, PREC.neg)}`
    case 'not': return `not ${printExpr(e.a, PREC.not)}`
    case 'logic': return `${printExpr(e.a, PREC[e.op])} ${e.op} ${printExpr(e.b, PREC[e.op] + 1)}`
    case 'cmp': return `${printExpr(e.a, PREC.add)} ${e.op} ${printExpr(e.b, PREC.add)}`
    case 'bin': {
      const p = prec(e)
      return `${printExpr(e.a, p)} ${e.op} ${printExpr(e.b, p + 1)}`
    }
    case 'fn': return `${e.name}(${e.args.map((a) => printExpr(a)).join(', ')})`
    default: return '?'
  }
}

function printList(list, depth, out) {
  const pad = INDENT.repeat(depth)
  if (list.length === 0) out.push(`${pad}pass`)
  for (const s of list) {
    switch (s.op) {
      case 'turn_on': out.push(`${pad}turn_on(${JSON.stringify(s.actuator)})`); break
      case 'turn_off': out.push(`${pad}turn_off(${JSON.stringify(s.actuator)})`); break
      case 'set_level': out.push(`${pad}set_level(${JSON.stringify(s.actuator)}, ${printExpr(s.level)})`); break
      case 'set_state': out.push(`${pad}set_state(${JSON.stringify(s.actuator)}, ${JSON.stringify(s.state)})`); break
      case 'wait': out.push(`${pad}wait(${printExpr(s.secs)})`); break
      case 'every':
        out.push(`${pad}every(${printExpr(s.secs)}):`)
        printList(s.body, depth + 1, out)
        break
      case 'forever':
        out.push(`${pad}while True:`)
        printList(s.body, depth + 1, out)
        break
      case 'repeat':
        out.push(`${pad}for ${s.var ?? '_'} in range(${printExpr(s.count)}):`)
        printList(s.body, depth + 1, out)
        break
      case 'repeat_until':
        out.push(`${pad}while ${s.cond.k === 'not' ? printExpr(s.cond.a) : `not ${printExpr(s.cond, PREC.not)}`}:`)
        printList(s.body, depth + 1, out)
        break
      case 'if':
        s.branches.forEach((b, i) => {
          out.push(`${pad}${i === 0 ? 'if' : 'elif'} ${printExpr(b.cond)}:`)
          printList(b.body, depth + 1, out)
        })
        if (s.orelse) {
          out.push(`${pad}else:`)
          printList(s.orelse, depth + 1, out)
        }
        break
      case 'call': out.push(`${pad}${s.name}()`); break
      case 'set': out.push(`${pad}${s.name} = ${printExpr(s.value)}`); break
      default: out.push(`${pad}pass`)
    }
  }
}

export function printProgram(program) {
  const out = []
  for (const name of Object.keys(program.functions).sort()) {
    out.push(`def ${name}():`)
    printList(program.functions[name].body, 1, out)
    out.push('')
  }
  if (program.main.length > 0) printList(program.main, 0, out)
  else if (Object.keys(program.functions).length === 0) out.push('# no commands yet')
  return out.join('\n').replace(/\n+$/, '') + '\n'
}
