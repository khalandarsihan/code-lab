// AST -> Python-like text (the "Show as Python" panel and the teacher's view). The parser (parse.js) reads this text back
// to the same AST, so blocks, text and the engine always agree.
const INDENT = '    '

export function printExpr(e, parent = 0) {
  switch (e.k) {
    case 'int': return String(e.v)
    case 'bool': return e.v ? 'True' : 'False'
    case 'var': return e.name
    case 'sense': return `${e.name}()`
    case 'facing': return `facing("${e.dir}")`
    case 'not': return `not ${printExpr(e.a, 3)}`
    case 'cmp': return paren(`${printExpr(e.a, 2)} ${e.op} ${printExpr(e.b, 2)}`, parent > 1)
    case 'add': return paren(`${printExpr(e.a, 2)} ${e.op} ${printExpr(e.b, 2)}`, parent > 1)
    default: return '?'
  }
}
const paren = (text, wrap) => (wrap ? `(${text})` : text)

/** `repeat until X` is `while not X:` (and `repeat until not X` is `while X:`). */
const whileHead = (cond) => (cond.k === 'not' ? `while ${printExpr(cond.a, 1)}:` : `while not ${cond.k === 'cmp' || cond.k === 'add' ? `(${printExpr(cond, 0)})` : printExpr(cond, 3)}:`)

function printList(list, depth, out) {
  const pad = INDENT.repeat(depth)
  if (list.length === 0) out.push(`${pad}pass`)
  for (const s of list) {
    switch (s.op) {
      case 'move_forward': out.push(`${pad}move_forward(${printExpr(s.n)})`); break
      case 'turn_left': case 'turn_right': case 'pick_up': case 'put_down': case 'wait': out.push(`${pad}${s.op}()`); break
      case 'repeat':
        out.push(`${pad}for ${s.var ?? '_'} in range(${printExpr(s.count)}):`)
        printList(s.body, depth + 1, out)
        break
      case 'repeat_until':
        out.push(pad + whileHead(s.cond))
        printList(s.body, depth + 1, out)
        break
      case 'if':
        s.branches.forEach((b, i) => {
          out.push(`${pad}${i === 0 ? 'if' : 'elif'} ${printExpr(b.cond, 0)}:`)
          printList(b.body, depth + 1, out)
        })
        if (s.orelse) {
          out.push(`${pad}else:`)
          printList(s.orelse, depth + 1, out)
        }
        break
      case 'call': out.push(`${pad}${s.name}()`); break
      case 'set': out.push(`${pad}${s.name} = ${printExpr(s.value, 0)}`); break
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
