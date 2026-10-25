import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { TASK_TYPES, checkTask, emptyAnswer, hasAnswer, publicSpec, validateTask } from '../../src/tasks/checkers/index.js'
import * as fx from '../../src/tasks/checkers/fileexplorer.js'
import { FormulaError, displayValue, evaluateSheet, parseFormula } from '../../src/tasks/checkers/formula.js'
import { shuffled, looksLikeRealLink, looksLikePhoneNumber } from '../../src/tasks/checkers/util.js'
import { FIXTURES } from './taskFixtures.mjs'

// ---- every type has a fixture; the canonical answer passes, an empty or wrong one fails ------------------------
test('there is a fixture for every task type', () => {
  assert.deepEqual([...new Set(Object.entries(FIXTURES).map(([k, f]) => f.type ?? k))].sort(), [...TASK_TYPES].sort())
})

for (const [key, f] of Object.entries(FIXTURES)) {
  const type = f.type ?? key
  test(`${key}: the spec is valid, the solution passes, an empty answer fails`, () => {
    assert.deepEqual(validateTask(type, f.spec, f.solution), [])
    const good = checkTask(type, f.spec, f.solution)
    assert.equal(good.passed, true)
    assert.equal(good.score, 1)
    const empty = checkTask(type, f.spec, emptyAnswer(type, f.spec))
    assert.equal(empty.passed, false)
    assert.equal(hasAnswer(type, f.spec, emptyAnswer(type, f.spec)), false)
    assert.equal(hasAnswer(type, f.spec, f.solution), true)
    for (const wrong of f.wrong) assert.equal(checkTask(type, f.spec, wrong).passed, false, JSON.stringify(wrong))
  })

  test(`${key}: hostile answers never throw and never pass`, () => {
    for (const bad of [null, undefined, 42, 'x', [], {}, { selected: 'all' }, { selected: [{}] }, { path: 'x' }, { cells: 5 }, { actions: [null, 5, { op: 'format' }] }, { blanks: [] }, { matches: 7 }, { typed: 9 }, { order: {} }, { placement: [] }]) {
      const out = checkTask(type, f.spec, bad)
      assert.equal(out.passed, false)
      assert.equal(typeof out.score, 'number')
    }
  })

  test(`${key}: the page can start an answer from the public spec alone`, () => {
    const pub = publicSpec(type, f.spec)
    assert.deepEqual(emptyAnswer(type, pub), emptyAnswer(type, f.spec))
    assert.equal(hasAnswer(type, pub, f.solution), true)
    assert.equal(hasAnswer(type, pub, emptyAnswer(type, pub)), false)
  })

  test(`${key}: the public spec has none of the secrets`, () => {
    const pub = JSON.stringify(publicSpec(type, f.spec))
    for (const secret of f.secrets) assert.equal(pub.includes(secret), false, `public spec leaks ${JSON.stringify(secret)}`)
  })
}

test('an unknown type fails safely', () => {
  assert.equal(checkTask('nope', {}, {}).passed, false)
})

// ---- mcq -------------------------------------------------------------------------------------------------------
test('mcq: several correct options need all of them and no wrong ones', () => {
  const spec = { question: 'q', options: ['a', 'b', 'c', 'd'], correct: [0, 2], explanation: 'because' }
  assert.equal(checkTask('mcq', spec, { selected: [0, 2] }).passed, true)
  assert.equal(checkTask('mcq', spec, { selected: [2, 0] }).passed, true)
  assert.equal(checkTask('mcq', spec, { selected: [0] }).passed, false)
  assert.equal(checkTask('mcq', spec, { selected: [0, 1, 2] }).passed, false)
  assert.equal(checkTask('mcq', spec, { selected: [0] }).score, 0.5)
  assert.equal(checkTask('mcq', spec, { selected: [1] }).score, 0)
  assert.equal(checkTask('mcq', spec, { selected: [0, 2] }).details.explanation, 'because')
  assert.equal(publicSpec('mcq', spec).multiple, true)
  assert.equal('correct' in publicSpec('mcq', spec), false)
})

test('mcq: the schema reports a missing correct answer, unknown fields and duplicates', () => {
  const ok = { question: 'q', options: ['a', 'b'], correct: [1], explanation: 'e' }
  assert.deepEqual(validateTask('mcq', ok, { selected: [1] }), [])
  assert.ok(validateTask('mcq', { ...ok, correct: [] }, { selected: [1] }).some((p) => /correct/.test(p)))
  assert.ok(validateTask('mcq', { ...ok, extra: 1 }, { selected: [1] }).some((p) => /unknown field "extra"/.test(p)))
  assert.ok(validateTask('mcq', { ...ok, options: ['a', 'A'] }, { selected: [1] }).some((p) => /duplicate/.test(p)))
  assert.ok(validateTask('mcq', ok, { selected: [0] }).some((p) => /does not pass/.test(p)))
})

// ---- match / sort ---------------------------------------------------------------------------------------------
test('match: reports which pairs are right without saying what the right ones are', () => {
  const { spec } = FIXTURES.match
  const out = checkTask('match', spec, { matches: { 0: spec.pairs[0].right, 1: 'zzz' } })
  assert.deepEqual(out.details.correct.slice(0, 2), [true, false])
  assert.equal(JSON.stringify(out.details).includes(spec.pairs[1].right), false)
  const pub = publicSpec('match', spec)
  assert.deepEqual(pub.rights, [...pub.rights].sort())
  assert.equal(pub.rights.length, spec.pairs.length + spec.distractors.length)
})

test('sort: order mode and bucket mode', () => {
  const order = FIXTURES.sortOrder
  assert.equal(checkTask('sort', order.spec, order.solution).passed, true)
  const swapped = { order: [...order.solution.order].reverse() }
  assert.equal(checkTask('sort', order.spec, swapped).passed, false)
  const pub = publicSpec('sort', order.spec)
  assert.deepEqual(pub.items, [...pub.items].sort())
  const bucket = FIXTURES.sort
  const placement = { ...bucket.solution.placement }
  const first = Object.keys(placement)[0]
  placement[first] = 'Nowhere'
  const out = checkTask('sort', bucket.spec, { placement })
  assert.equal(out.passed, false)
  assert.equal(out.details.items.find((m) => m.item === first).correct, false)
})

test('sort: rejects a spec with both modes or repeated items', () => {
  assert.ok(validateTask('sort', { items: ['a', 'b'], order: [0, 1], buckets: { X: ['a'], Y: ['b'] } }, {}).length > 0)
  assert.ok(validateTask('sort', { buckets: { X: ['a'], Y: ['a'] } }, {}).some((p) => /twice/.test(p)))
})

// ---- hotspot ---------------------------------------------------------------------------------------------------
test('hotspot: reasons come back only for the parts the student marked', () => {
  const { spec } = FIXTURES.hotspot
  const sus = spec.segments.filter((s) => s.suspicious)
  const out = checkTask('hotspot', spec, { selected: [sus[0].id] })
  assert.equal(out.passed, false)
  assert.equal(out.details.missed, sus.length - 1)
  assert.equal(out.details.feedback.length, 1)
  assert.equal(out.details.feedback[0].reason, sus[0].reason)
  for (const other of sus.slice(1)) assert.equal(JSON.stringify(out.details).includes(other.reason), false)
  const fine = spec.segments.find((s) => !s.suspicious)
  const wrong = checkTask('hotspot', spec, { selected: [...sus.map((s) => s.id), fine.id] })
  assert.equal(wrong.passed, false)
  assert.equal(wrong.details.feedback.find((f) => f.id === fine.id).correct, false)
})

test('hotspot: mock content may not contain a real-looking link', () => {
  const bad = { kind: 'email', segments: [{ id: 'a', text: 'Visit www.somebank.com now', suspicious: true, reason: 'r' }, { id: 'b', text: 'ok' }, { id: 'c', text: 'fine', suspicious: false }] }
  assert.ok(validateTask('hotspot', bad, { selected: ['a'] }).some((p) => /real-looking/.test(p)))
  assert.equal(looksLikeRealLink('prize-claim.example/win'), false)
  assert.equal(looksLikeRealLink('http://x.example'), true)
  assert.equal(looksLikeRealLink('claim at bank.com'), true)
  assert.equal(looksLikePhoneNumber('call 0300 123 4567'), true)
  assert.equal(looksLikePhoneNumber('Grade 6, 12 students'), false)
})

// ---- scenario ---------------------------------------------------------------------------------------------------
test('scenario: safe tags and feedback stay on the server until a choice is made', () => {
  const { spec, solution } = FIXTURES.scenario
  const pub = JSON.stringify(publicSpec('scenario', spec))
  assert.equal(pub.includes('"safe"'), false)
  assert.equal(pub.includes('feedback'), false)
  const first = checkTask('scenario', spec, { path: [] })
  assert.equal(first.details.steps.length, 0)
  assert.equal(first.details.complete, false)
  assert.equal(JSON.stringify(first.details).includes('Good choice'), false)
  assert.equal(checkTask('scenario', spec, solution).details.ending, 'safe')
  const unsafe = checkTask('scenario', spec, { path: [0] })
  assert.equal(unsafe.details.complete, true)
  assert.equal(unsafe.details.ending, 'unsafe')
  assert.equal(unsafe.passed, false)
})

test('scenario: finds unreachable nodes, dead ends and a missing safe ending', () => {
  const base = {
    start: 'a',
    nodes: {
      a: { text: 't', choices: [{ label: 'x', next: 'b', feedback: 'f', safe: true }, { label: 'y', next: 'c', feedback: 'f', safe: false }] },
      b: { text: 'one', end: 'safe' },
      c: { text: 'two', end: 'unsafe' },
    },
  }
  assert.ok(validateTask('scenario', { ...base, nodes: { ...base.nodes, bad: base.nodes.c } }, { path: [0] }).some((p) => /hint at the outcome/.test(p)))
  assert.deepEqual(validateTask('scenario', base, { path: [0] }), [])
  const orphan = structuredClone(base)
  orphan.nodes.d = { text: 'lost', end: 'safe' }
  assert.ok(validateTask('scenario', orphan, { path: [0] }).some((p) => /unreachable/.test(p)))
  const noSafe = structuredClone(base)
  noSafe.nodes.b.end = 'unsafe'
  assert.ok(validateTask('scenario', noSafe, { path: [0] }).some((p) => /no safe ending/.test(p)))
  const noExit = structuredClone(base)
  noExit.nodes.c = { text: 'loop', choices: [{ label: 'a', next: 'c', feedback: 'f', safe: false }, { label: 'b', next: 'c', feedback: 'f', safe: false }] }
  assert.ok(validateTask('scenario', noExit, { path: [0] }).some((p) => /no safe ending can be reached/.test(p)))
})

test('scenario: maxUnsafe limits the unsafe choices on the way to a safe ending', () => {
  const spec = {
    start: 'a',
    passRule: { type: 'safeEnding', maxUnsafe: 0 },
    nodes: {
      a: { text: 't', choices: [{ label: 'x', next: 'b', feedback: 'f', safe: false }, { label: 'y', next: 'e', feedback: 'f', safe: true }] },
      b: { text: 't', choices: [{ label: 'x', next: 'e', feedback: 'f', safe: true }, { label: 'y', next: 'u', feedback: 'f', safe: false }] },
      e: { text: 'one', end: 'safe' },
      u: { text: 'two', end: 'unsafe' },
    },
  }
  assert.equal(checkTask('scenario', spec, { path: [1] }).passed, true)
  assert.equal(checkTask('scenario', spec, { path: [0, 0] }).passed, false)
})

// ---- typing ------------------------------------------------------------------------------------------------------
test('typing: accuracy, speed, completion, and Arabic', () => {
  const spec = { passage: 'the quick brown fox', minAccuracy: 90, minWpm: 10 }
  const ms = 15000 // 19 chars in 15 s = about 15 wpm
  assert.equal(checkTask('typing', spec, { typed: 'the quick brown fox', elapsedMs: ms }).passed, true)
  assert.equal(checkTask('typing', spec, { typed: 'the quick brown fox', elapsedMs: 120000 }).passed, false) // too slow
  assert.equal(checkTask('typing', spec, { typed: 'the quick brown', elapsedMs: ms }).passed, false) // not finished
  assert.equal(checkTask('typing', spec, { typed: 'the quack brown fox', elapsedMs: ms }).details.accuracy, 94.7)
  assert.equal(checkTask('typing', { passage: 'the quick brown fox', minAccuracy: 98 }, { typed: 'the quack brown fox', elapsedMs: ms }).passed, false)
  assert.equal(checkTask('typing', spec, { typed: 'the quick brown fox and then some more', elapsedMs: ms }).passed, false) // extra text counts as mistakes
  const ar = { passage: 'اللغة العربية جميلة', language: 'ar', minAccuracy: 95 }
  assert.equal(checkTask('typing', ar, { typed: 'اللغة العربية جميلة', elapsedMs: 20000 }).passed, true)
  assert.equal(checkTask('typing', ar, { typed: 'اللغة العربية جميله', elapsedMs: 20000 }).passed, false)
  assert.equal(checkTask('typing', { passage: 'a\nb' }, { typed: 'a\r\nb', elapsedMs: 5000 }).passed, true)
})

// ---- fillblanks ---------------------------------------------------------------------------------------------------
test('fillblanks: alternatives, case rules and extra spaces', () => {
  const spec = {
    text: 'A {blank:a} stores. Type {blank:b}.',
    blanks: { a: { answers: ['hard disk', 'disk'] }, b: { answers: ['Print'], caseSensitive: true } },
  }
  assert.equal(checkTask('fillblanks', spec, { blanks: { a: '  Hard   Disk ', b: 'Print' } }).passed, true)
  assert.equal(checkTask('fillblanks', spec, { blanks: { a: 'DISK', b: 'print' } }).passed, false)
  assert.deepEqual(checkTask('fillblanks', spec, { blanks: { a: 'disk', b: 'print' } }).details.blanks, [{ id: 'a', correct: true }, { id: 'b', correct: false }])
  assert.equal(JSON.stringify(publicSpec('fillblanks', spec)).includes('disk'), false)
  assert.ok(validateTask('fillblanks', { text: 'x {blank:a}', blanks: {} }, {}).some((p) => /missing correct answer/.test(p)))
})

// ---- file explorer ----------------------------------------------------------------------------------------------------
test('fileexplorer: create, rename, move, delete and restore', () => {
  const spec = { initial: [{ name: 'a.txt', type: 'file' }, { name: 'Docs', type: 'folder', children: [{ name: 'b.txt', type: 'file' }] }], goals: [{ label: 'x', type: 'exists', path: 'Docs' }] }
  let state = fx.buildState(spec.initial)
  const run = (action) => {
    const step = fx.applyAction(state, action)
    if (!step.error) state = step.state
    return step.error
  }
  assert.equal(run({ op: 'create', in: 'Docs', name: 'Maths' }), undefined)
  assert.equal(run({ op: 'create', in: 'Docs', name: 'maths' }), 'name-exists')
  assert.equal(run({ op: 'create', name: 'a/b' }), 'name-invalid')
  assert.equal(run({ op: 'create', name: '   ' }), 'name-empty')
  assert.equal(run({ op: 'rename', path: 'a.txt', name: 'notes.txt' }), undefined)
  assert.equal(run({ op: 'move', path: 'notes.txt', to: 'Docs/Maths' }), undefined)
  assert.equal(fx.resolvePath(state, 'Docs/Maths/notes.txt') !== null, true)
  assert.equal(run({ op: 'move', path: 'Docs', to: 'Docs/Maths' }), 'into-itself')
  assert.equal(run({ op: 'delete', path: 'Docs/b.txt' }), undefined)
  assert.equal(fx.resolvePath(state, 'Docs/b.txt'), null)
  assert.equal(state.bin.length, 1)
  assert.equal(run({ op: 'restore', path: 'Docs/b.txt' }), undefined)
  assert.equal(fx.resolvePath(state, 'Docs/b.txt') !== null, true)
  assert.equal(run({ op: 'restore', path: 'Docs/b.txt' }), 'not-found')
  // deleting a folder takes what is inside with it, and restoring brings it back
  assert.equal(run({ op: 'delete', path: 'Docs' }), undefined)
  assert.equal(fx.resolvePath(state, 'Docs/b.txt'), null)
  assert.equal(run({ op: 'restore', path: 'Docs' }), undefined)
  assert.equal(fx.resolvePath(state, 'Docs/b.txt') !== null, true)
})

test('fileexplorer: goals follow an item by identity, not by name', () => {
  const spec = {
    initial: [{ name: 'old.txt', type: 'file' }, { name: 'Docs', type: 'folder', children: [] }, { name: 'gone.txt', type: 'file' }],
    goals: [
      { label: 'renamed', type: 'renamed', from: 'old.txt', to: 'new.txt' },
      { label: 'moved', type: 'moved', from: 'old.txt', to: 'Docs' },
      { label: 'binned', type: 'inBin', path: 'gone.txt' },
      { label: 'not at top', type: 'notExists', path: 'gone.txt' },
    ],
  }
  const good = { actions: [{ op: 'rename', path: 'old.txt', name: 'new.txt' }, { op: 'move', path: 'new.txt', to: 'Docs' }, { op: 'delete', path: 'gone.txt' }] }
  assert.equal(checkTask('fileexplorer', spec, good).passed, true)
  const out = checkTask('fileexplorer', spec, { actions: [{ op: 'rename', path: 'old.txt', name: 'new.txt' }] })
  assert.deepEqual(out.details.goals.map((g) => g.passed), [true, false, false, false])
  assert.equal(checkTask('fileexplorer', spec, { actions: [{ op: 'delete', path: 'nothing.txt' }] }).details.invalidAction, true)
  assert.ok(validateTask('fileexplorer', { ...spec, goals: [{ label: 'x', type: 'renamed', from: 'missing.txt', to: 'b.txt' }] }, {}).some((p) => /never be met/.test(p)))
})

// ---- the formula engine ----------------------------------------------------------------------------------------------------
const sheet = (cells) => evaluateSheet(cells, 10, 10)
const val = (cells, ref) => sheet(cells).valueOf(ref)

test('formula: arithmetic, precedence and cell references', () => {
  assert.equal(val({ A1: '=1+2*3' }, 'A1'), 7)
  assert.equal(val({ A1: '=(1+2)*3' }, 'A1'), 9)
  assert.equal(val({ A1: '=-2*-3' }, 'A1'), 6)
  assert.equal(val({ A1: '=10/4' }, 'A1'), 2.5)
  assert.equal(val({ A1: '4', B1: '=A1*A1+A2' }, 'B1'), 16)
  assert.equal(val({ A1: '=7 - 2 - 1' }, 'A1'), 4)
  assert.equal(displayValue(val({ A1: '=0.1+0.2' }, 'A1')), '0.3')
})

test('formula: SUM AVERAGE MIN MAX COUNT over ranges, lists and expressions', () => {
  const cells = { A1: '10', A2: '20', A3: '30', A4: 'text', A5: '' }
  assert.equal(val({ ...cells, B1: '=SUM(A1:A5)' }, 'B1'), 60)
  assert.equal(val({ ...cells, B1: '=AVERAGE(A1:A4)' }, 'B1'), 20)
  assert.equal(val({ ...cells, B1: '=MIN(A1:A3)' }, 'B1'), 10)
  assert.equal(val({ ...cells, B1: '=MAX(A1:A3, 99)' }, 'B1'), 99)
  assert.equal(val({ ...cells, B1: '=COUNT(A1:A5)' }, 'B1'), 3)
  assert.equal(val({ ...cells, B1: '=sum(a1:a3)/COUNT(A1:A3)' }, 'B1'), 20)
  assert.equal(val({ ...cells, B1: '=SUM(A3:A1)' }, 'B1'), 60) // backwards range
  assert.equal(val({ B1: '=SUM(A1:A3)' }, 'B1'), 0)
})

test('formula: errors are values, not crashes', () => {
  assert.deepEqual(val({ A1: '=1/0' }, 'A1'), { error: '#DIV/0!' })
  assert.deepEqual(val({ A1: '=AVERAGE(B1:B3)' }, 'A1'), { error: '#DIV/0!' })
  assert.deepEqual(val({ A1: 'hello', B1: '=A1+1' }, 'B1'), { error: '#VALUE!' })
  assert.deepEqual(val({ A1: '=1+' }, 'A1'), { error: '#ERR!' })
  assert.deepEqual(val({ A1: '=FOO(1)' }, 'A1'), { error: '#ERR!' })
  assert.deepEqual(val({ A1: '=Z99' }, 'A1'), { error: '#REF!' })
  assert.deepEqual(val({ A1: '=B1', B1: '=A1' }, 'A1'), { error: '#CIRC!' })
  assert.deepEqual(val({ A1: '=A1+1' }, 'A1'), { error: '#CIRC!' })
  assert.deepEqual(val({ A1: '=A2:A3' }, 'A1'), { error: '#VALUE!' })
  assert.deepEqual(val({ A1: '=1/0', B1: '=A1+1' }, 'B1'), { error: '#DIV/0!' })
})

test('formula: hostile input is refused, never executed', () => {
  for (const text of ['=alert(1)', '=constructor', '=this.x', '=process.exit()', '=(()=>1)()', '=1;2', '="a"', '=`x`', '=__proto__', '=A1.B2', '=' + '('.repeat(200) + '1' + ')'.repeat(200), '=' + '1+'.repeat(300) + '1']) {
    assert.throws(() => parseFormula(text), FormulaError, text)
  }
  assert.deepEqual(val({ A1: '=constructor' }, 'A1'), { error: '#ERR!' })
})

test('formula: no eval and no Function constructor anywhere in the task code', () => {
  const dirs = ['src/tasks']
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.(js|jsx)$/.test(e.name) ? [`${dir}/${e.name}`] : []))
  for (const file of dirs.flatMap(walk)) {
    const code = readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    assert.equal(/\beval\s*\(/.test(code), false, `${file} uses eval`)
    assert.equal(/new\s+Function\b|\bFunction\s*\(/.test(code), false, `${file} uses the Function constructor`)
    assert.equal(/dangerouslySetInnerHTML|innerHTML\s*=|insertAdjacentHTML/.test(code), false, `${file} writes HTML`)
    assert.equal(/\bfetch\s*\(|XMLHttpRequest|new\s+WebSocket|sendBeacon/.test(code), false, `${file} fetches remote content`)
  }
})

// ---- spreadsheet ------------------------------------------------------------------------------------------------------
test('spreadsheet: goals check values, formulas and the chart range; locked cells cannot be changed', () => {
  const { spec, solution } = FIXTURES.spreadsheet
  assert.equal(checkTask('spreadsheet', spec, solution).passed, true)
  const typedTotal = { ...solution, cells: { ...solution.cells, B6: '60' } }
  const out = checkTask('spreadsheet', spec, typedTotal)
  assert.equal(out.passed, false) // the right number typed in by hand does not satisfy a "uses SUM" goal
  assert.ok(out.details.goals.some((g) => g.passed))
  const locked = { ...solution, cells: { ...solution.cells, B2: '999' } }
  assert.equal(checkTask('spreadsheet', spec, locked).passed, checkTask('spreadsheet', spec, solution).passed)
  assert.equal(checkTask('spreadsheet', spec, { ...solution, chart: { range: 'a2:a5' } }).passed, false)
})

test('spreadsheet: finds goals that can never be met', () => {
  const spec = { rows: 3, cols: 3, cells: { A1: '5' }, locked: ['A1'], goals: [{ label: 'x', type: 'value', cell: 'A1', equals: 6 }] }
  assert.ok(validateTask('spreadsheet', spec, { cells: {} }).some((p) => /never be met/.test(p)))
  const outside = { rows: 3, cols: 3, cells: {}, goals: [{ label: 'x', type: 'value', cell: 'E9', equals: 1 }] }
  assert.ok(validateTask('spreadsheet', outside, { cells: {} }).some((p) => /outside the grid/.test(p)))
  const fn = { rows: 3, cols: 3, cells: {}, goals: [{ label: 'x', type: 'formula', cell: 'A1', functions: ['EVAL'] }] }
  assert.ok(validateTask('spreadsheet', fn, { cells: {} }).some((p) => /functions/.test(p)))
  assert.ok(validateTask('spreadsheet', { ...spec, extra: 1 }, { cells: {} }).some((p) => /unknown field/.test(p)))
})

// ---- small helpers -------------------------------------------------------------------------------------------------------
test('shuffled is deterministic for a seed and keeps every item', () => {
  const list = [1, 2, 3, 4, 5, 6, 7, 8]
  assert.deepEqual(shuffled(list, 7), shuffled(list, 7))
  assert.deepEqual([...shuffled(list, 7)].sort(), list)
  assert.notDeepEqual(shuffled(list, 7), shuffled(list, 8))
})

test('the task fixtures file is valid JSON-compatible (they travel as lesson JSON)', () => {
  for (const f of Object.values(FIXTURES)) JSON.parse(JSON.stringify({ spec: f.spec, solution: f.solution }))
  assert.ok(readFileSync(new URL('../../src/tasks/checkers/index.js', import.meta.url), 'utf8').length > 0)
})

// ---- passwordmeter ---------------------------------------------------------------------------------------------------
import { evaluateRules, strengthOf } from '../../src/tasks/checkers/passwordmeter.js'

test('passwordmeter: the rules are worked out locally and common passwords never pass', () => {
  const spec = { minLength: 12, avoid: ['Asha'], required: ['length', 'notCommon'] }
  const rules = (p) => evaluateRules(p, spec)
  assert.equal(rules('').length, false)
  assert.equal(rules('Blue-Mango-Rides-12-Buses').length, true)
  assert.deepEqual([rules('Blue-Mango-Rides-12-Buses').lower, rules('Blue-Mango-Rides-12-Buses').upper, rules('Blue-Mango-Rides-12-Buses').digit, rules('Blue-Mango-Rides-12-Buses').symbol], [true, true, true, true])
  for (const common of ['password', 'Password123', '123456', 'qwerty', 'cricket2010', 'iloveyou!', 'LETMEIN']) assert.equal(rules(common).notCommon, false, common)
  assert.equal(rules('aaa-bbb-ccc-ddd').noRepeat, false)
  assert.equal(rules('abcd-Zx9').noRepeat, false) // a run
  assert.equal(rules('Tiger!Lamp7Moon').noRepeat, true)
  assert.equal(rules('ashaIsGreat77').noPersonal, false)
  assert.equal(rules('Tiger!Lamp7Moon').noPersonal, true)
  assert.equal(rules('éèüÄ9-ñ').lower, true) // other alphabets count as letters
  assert.equal(strengthOf(rules(''), 0), 'empty')
  assert.equal(strengthOf(rules('abc'), 3), 'weak')
  assert.equal(strengthOf(rules('Blue-Mango-Rides-12-Buses'), 25), 'strong')
})

test('passwordmeter: the answer holds rule results only, and the checker needs every required rule', () => {
  const { spec, solution } = FIXTURES.passwordmeter
  assert.deepEqual(Object.keys(solution).sort(), ['passed', 'rules'])
  const claimed = { ...solution, passed: false }
  assert.equal(checkTask('passwordmeter', spec, claimed).passed, false)
  const missing = { rules: { ...solution.rules, upper: false }, passed: true }
  assert.equal(checkTask('passwordmeter', spec, missing).passed, false) // a rule that is required but not met
  assert.equal(checkTask('passwordmeter', spec, { rules: { ...solution.rules, symbol: false }, passed: true }).passed, false)
  assert.deepEqual(validateTask('passwordmeter', { ...spec, required: [] }, solution).length > 0, true)
  assert.ok(validateTask('passwordmeter', { ...spec, extra: 1 }, solution).some((p) => /unknown field/.test(p)))
  assert.ok(validateTask('passwordmeter', { ...spec, required: ['length', 'telepathy'] }, solution).length > 0)
})
