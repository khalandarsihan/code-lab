import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { SECRET, passes, python, startMarker } from './helpers.mjs'

let marker
before(async () => {
  marker = await startMarker({ concurrency: 1, queueMax: 1 })
})
after(async () => marker.close())

const hello = python('print("hello world")', [{ label: 'says hello', stdoutIncludes: 'hello' }, { label: 'says bye', stdoutIncludes: 'bye' }])

describe('authentication and input checks', () => {
  test('health check needs no secret and reveals nothing', async () => {
    const res = await fetch(marker.url + '/healthz')
    assert.deepEqual(await res.json(), { ok: true })
  })

  test('no secret, wrong secret, almost-right secret: 401', async () => {
    for (const headers of [{}, { 'x-marker-secret': 'nope' }, { 'x-marker-secret': SECRET + 'x' }, { 'x-marker-secret': SECRET.slice(0, -1) }, { authorization: SECRET }]) {
      const r = await marker.post(hello, headers)
      assert.equal(r.status, 401)
      assert.equal(JSON.stringify(r.body).includes(SECRET), false)
    }
  })

  test('bad requests are refused before any code runs', async () => {
    const bad = [
      '{not json',
      '[]',
      { runtime: 'ruby', code: 'x', tests: [{ label: 'a' }] },
      { runtime: 'python', code: 5, tests: [{ label: 'a' }] },
      { runtime: 'python', code: 'x', tests: [] },
      { runtime: 'python', code: 'x', tests: [{ nolabel: 1 }] },
      { runtime: 'python', code: 'x'.repeat(30_000), tests: [{ label: 'a' }] },
      { runtime: 'sql', database: '../../etc/passwd', code: 'SELECT 1', tests: [{ label: 'a' }] },
      { runtime: 'sql', database: 'nodb', code: 'SELECT 1', tests: [{ label: 'a' }] },
      { runtime: 'sql', code: 'SELECT 1', tests: [{ label: 'a' }] },
      { runtime: 'web', code: 'not an object', tests: [{ label: 'a' }] },
      { runtime: 'web', code: { html: 5 }, tests: [{ label: 'a' }] },
    ]
    for (const body of bad) {
      const r = await marker.post(body)
      assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80))
    }
  })

  test('a huge body is refused', async () => {
    const r = await marker.post(JSON.stringify({ runtime: 'python', code: 'x'.repeat(2_000_000), tests: [{ label: 'a' }] }))
    assert.equal(r.status, 413)
  })

  test('only POST /mark does anything', async () => {
    for (const [method, path] of [['GET', '/mark'], ['POST', '/'], ['GET', '/'], ['DELETE', '/mark']]) {
      const res = await fetch(marker.url + path, { method, headers: { 'x-marker-secret': SECRET } })
      assert.equal(res.status, 404)
    }
  })
})

describe('marking', () => {
  test('returns label and pass only: no hints, no expected data', async () => {
    const r = await marker.post(python('print("hello world")', [{ label: 'exact', stdoutEquals: 'SECRET-EXPECTED', hint: 'SECRET-HINT' }]))
    assert.equal(r.status, 200)
    assert.deepEqual(r.body.results, [{ label: 'exact', pass: false }])
    assert.equal(JSON.stringify(r.body).includes('SECRET'), false)
  })

  test('python: tests pass and fail like the browser says', async () => {
    const r = await marker.post(hello)
    assert.deepEqual(passes(r), [true, false])
  })

  test('python: a crash in the student code is a failed answer with a message', async () => {
    const r = await marker.post(python('print(undefined_name)', [{ label: 'x', stdoutIncludes: 'x' }]))
    assert.equal(r.status, 200)
    assert.deepEqual(passes(r), [false])
    assert.match(r.body.run_error, /NameError/)
  })

  test('python: input() and assert tests work', async () => {
    const code = 'name = input()\nprint("Hi " + name)\ntotal = 6 * 7'
    const r = await marker.post(python(code, [{ label: 'greets', stdin: 'Asha', stdoutEquals: 'Hi Asha' }, { label: 'total', stdin: 'Asha', assert: 'total == 42' }]))
    assert.deepEqual(passes(r), [true, true])
  })

  test('sql: replays earlier tasks and compares results', async () => {
    const r = await marker.post({
      runtime: 'sql',
      database: 'school',
      prior: [],
      code: 'SELECT COUNT(*) FROM students',
      tests: [{ label: 'same as reference', resultEquals: { solutionQuery: 'SELECT COUNT(*) FROM students' } }, { label: 'wrong', rowCount: 7 }],
    })
    assert.deepEqual(passes(r), [true, false], JSON.stringify(r.body))
  })

  test('web: html and css tests', async () => {
    const r = await marker.post({
      runtime: 'web',
      code: { html: '<h1 id="t">Hello</h1>', css: 'h1 { color: red }', js: '' },
      tests: [{ label: 'text', selector: 'h1', textIncludes: 'hello' }, { label: 'red', selector: 'h1', style: { property: 'color', value: 'red' } }, { label: 'p', selector: 'p' }],
    })
    assert.deepEqual(passes(r), [true, true, false])
  })

  test('web: page-level checks (viewport, variables, contrast, accessibility, validity) run in the sandbox', async () => {
    const r = await marker.post({
      runtime: 'web',
      code: {
        html: '<main><h1>Shop</h1><label for="e">Email</label><input id="e" type="email" required><img src="a.png" alt="A shop"></main>',
        css: ':root{--c:#1a1a1a} body{background:#fff;color:var(--c)} main{display:flex;flex-direction:column} @media (min-width:600px){main{flex-direction:row}}',
        js: '',
      },
      tests: [
        { label: 'row when wide', selector: 'main', at: { width: 1024 }, computed: { property: 'flex-direction', value: 'row' } },
        { label: 'column when narrow', selector: 'main', at: { width: 360 }, computed: { property: 'flex-direction', value: 'column' } },
        { label: 'variable', selector: 'body', computed: { property: 'color', value: '#1a1a1a' } },
        { label: 'contrast', selector: 'body', contrast: 7 },
        { label: 'labels and alt', selector: 'body', a11y: ['label', 'img-alt'] },
        { label: 'email rule', selector: '#e', validity: [{ value: 'nope', flag: 'typeMismatch' }, { value: 'a@b.co', valid: true }] },
        { label: 'no sideways scroll', selector: 'body', at: { width: 360 }, noHorizontalScroll: true },
        { label: 'wrong on purpose', selector: 'main', at: { width: 360 }, computed: { property: 'flex-direction', value: 'row' } },
      ],
    })
    assert.deepEqual(passes(r), [true, true, true, true, true, true, true, false], JSON.stringify(r.body))
  })

  test('a busy service says 503 instead of piling up work', async () => {
    const slow = python('while True:\n    pass', [{ label: 'x', stdoutIncludes: 'x' }])
    const calls = [marker.post(slow), marker.post(slow), marker.post(slow)]
    const results = await Promise.all(calls)
    const statuses = results.map((r) => r.status).sort()
    assert.ok(statuses.includes(503), statuses.join())
    assert.ok(results.filter((r) => r.status === 200).every((r) => r.body.contained === 'timeout'))
  })
})
