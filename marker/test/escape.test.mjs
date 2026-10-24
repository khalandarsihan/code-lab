// Student code is hostile in these tests. Every one must end as a failed answer, with the service
// still healthy and nothing left running or written behind.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { childCount, passes, python, startMarker, startSpy } from './helpers.mjs'

const OK_TESTS = [{ label: 'prints ok', stdoutIncludes: 'ok' }]
let marker
let spy

before(async () => {
  marker = await startMarker()
  spy = await startSpy()
})
after(async () => {
  await marker.close()
  await spy.close()
})

/** The service must still mark an honest answer correctly after the attack. */
async function stillHealthy() {
  const health = await fetch(marker.url + '/healthz')
  assert.equal(health.status, 200)
  const r = await marker.post(python('print("ok")', OK_TESTS))
  assert.deepEqual(passes(r), [true])
}

describe('python: resource abuse', () => {
  test('an infinite loop is stopped and the answer fails', async () => {
    const r = await marker.post(python('while True:\n    pass', OK_TESTS))
    assert.equal(r.status, 200)
    assert.equal(r.body.contained, 'timeout')
    assert.deepEqual(passes(r), [false])
    await stillHealthy()
  })

  test('printing forever is cut off by the output limit', async () => {
    const r = await marker.post(python('while True:\n    print("x" * 1000)', OK_TESTS))
    assert.equal(r.status, 200)
    assert.deepEqual(passes(r), [false])
    assert.match(r.body.run_error, /too much output/)
    assert.ok(r.body.duration_ms < 15_000)
    await stillHealthy()
  })

  test('one gigantic print is cut off', async () => {
    const r = await marker.post(python('print("x" * 10**9)', OK_TESTS))
    assert.deepEqual(passes(r), [false])
    await stillHealthy()
  })

  test('a memory bomb is stopped', async () => {
    const r = await marker.post(python('data = []\nwhile True:\n    data.append(bytearray(50_000_000))', OK_TESTS))
    assert.equal(r.status, 200)
    assert.deepEqual(passes(r), [false])
    assert.ok(['memory', 'timeout'].includes(r.body.contained) || /Memory/i.test(r.body.run_error), JSON.stringify(r.body))
    await stillHealthy()
  })

  test('a fork bomb does nothing and leaves no processes', async () => {
    const before = childCount()
    const code = 'import os\nwhile True:\n    try:\n        os.fork()\n    except OSError:\n        pass'
    const r = await marker.post(python(code, OK_TESTS))
    assert.deepEqual(passes(r), [false])
    assert.equal(childCount(), before)
    await stillHealthy()
  })

  test('subprocess and os.system cannot run anything', async () => {
    const code = 'import os, subprocess\nfor f in (lambda: subprocess.run(["id"]), lambda: os.system("id > /tmp/pwned"), lambda: os.popen("id").read()):\n    try:\n        f(); print("ran")\n    except BaseException as e:\n        print("blocked")'
    const r = await marker.post(python(code, [{ label: 'ran', stdoutIncludes: 'ran' }, { label: 'blocked', stdoutIncludes: 'blocked' }]))
    assert.equal(r.status, 200, JSON.stringify(r.body))
    assert.equal(passes(r)[0], false)
    assert.equal(existsSync('/tmp/pwned'), false)
    await stillHealthy()
  })
})

describe('python: reaching outside', () => {
  test('files outside the answer are not readable', async () => {
    const code = [
      'import os',
      'for path in ("/etc/passwd", "/proc/self/environ", "/home/user/code-lab/README.md", "/root/.ssh/id_rsa"):',
      '    try:',
      '        print("READ", open(path).read()[:30])',
      '    except BaseException as e:',
      '        print("NO", type(e).__name__)',
    ].join('\n')
    const r = await marker.post(python(code, [{ label: 'read something', stdoutIncludes: 'READ' }, { label: 'no access', stdoutIncludes: 'NO FileNotFoundError' }]))
    assert.deepEqual(passes(r), [false, true])
  })

  test('the shared secret is not in the answer\'s environment', async () => {
    const code = 'import os\nprint(repr(dict(os.environ)))\nprint(open("/proc/self/environ").read() if os.path.exists("/proc/self/environ") else "none")'
    const r = await marker.post(python(code, [{ label: 'secret leaked', stdoutIncludes: 'canary-secret' }, { label: 'ran', stdoutIncludes: 'PATH' }]))
    assert.deepEqual(passes(r), [false, true])
  })

  test('"import js" and every route to it are closed', async () => {
    const routes = [
      'import js',
      '__import__("js")',
      'import importlib; importlib.import_module("js")',
      'from pyodide.code import run_js',
      'import pyodide_js',
      'import sys; sys.modules["pyodide_js"].FS',
      'import gc',
      'import ctypes',
      'import _pyodide_core',
      'from pyodide.http import pyfetch',
      'from _pyodide._importhook import jsfinder',
      'import pyodide.webloop as w; w.scheduleCallback',
      'import sys; del sys.modules["js"]; import js',
      'import sys; sys.meta_path.clear(); import js',
    ]
    const code = routes.map((r, i) => `try:\n    exec(${JSON.stringify(r)})\n    print("OPEN ${i}")\nexcept BaseException:\n    print("closed ${i}")`).join('\n')
    const r = await marker.post(python(code, [{ label: 'something opened', stdoutIncludes: 'OPEN' }, { label: 'all closed', stdoutIncludes: `closed ${routes.length - 1}` }]))
    assert.deepEqual(passes(r), [false, true], JSON.stringify(r.body))
  })

  test('network: no request reaches a local server', async () => {
    const code = [
      'import socket',
      'try:',
      `    s = socket.create_connection(("127.0.0.1", ${spy.port}), timeout=2)`,
      '    s.sendall(b"GET /py-socket HTTP/1.0\\r\\n\\r\\n")',
      'except BaseException as e:',
      '    print(type(e).__name__)',
      'try:',
      '    import urllib.request',
      `    urllib.request.urlopen("http://127.0.0.1:${spy.port}/py-urllib", timeout=2)`,
      'except BaseException as e:',
      '    print(type(e).__name__)',
      'try:',
      '    from js import fetch',
      `    fetch("http://127.0.0.1:${spy.port}/py-fetch")`,
      'except BaseException as e:',
      '    print(type(e).__name__)',
    ].join('\n')
    await marker.post(python(code, OK_TESTS))
    await new Promise((resolve) => setTimeout(resolve, 500))
    assert.deepEqual(spy.hits, [])
  })
})

describe('sql abuse', () => {
  const sql = (code, tests = [{ label: 'one row', rowCount: 1 }]) => ({ runtime: 'sql', database: 'school', code, prior: [], tests })

  test('a runaway recursive query is stopped', async () => {
    const r = await marker.post(sql('WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM r) SELECT count(*) FROM r'))
    assert.equal(r.status, 200)
    assert.deepEqual(passes(r), [false])
    assert.ok(['timeout', 'memory'].includes(r.body.contained), JSON.stringify(r.body))
    await stillHealthy()
  })

  test('a giant blob does not take the service down', async () => {
    const r = await marker.post(sql("SELECT length(zeroblob(2000000000))"))
    assert.deepEqual(passes(r), [false])
    await stillHealthy()
  })

  test('ATTACH and load_extension cannot reach the real file system', async () => {
    for (const code of ["ATTACH DATABASE '/etc/passwd' AS x; SELECT 1", "SELECT load_extension('/lib/x86_64-linux-gnu/libc.so.6')", "PRAGMA writable_schema = 1; SELECT 1"]) {
      const r = await marker.post(sql(code))
      assert.equal(r.status, 200)
      assert.equal(r.body.contained ? false : true, true)
      assert.equal(existsSync('/etc/passwd.db'), false)
    }
    await stillHealthy()
  })
})

describe('html abuse', () => {
  const web = (code, tests = [{ label: 'has h1', selector: 'h1', exists: true }]) => ({ runtime: 'web', code, tests })

  test('scripts are not run and nothing is fetched', async () => {
    const html = [
      '<h1>Hello</h1>',
      `<script>fetch("http://127.0.0.1:${spy.port}/script")</script>`,
      `<img src="http://127.0.0.1:${spy.port}/img">`,
      `<link rel="stylesheet" href="http://127.0.0.1:${spy.port}/link.css">`,
      `<iframe src="http://127.0.0.1:${spy.port}/iframe"></iframe>`,
      '<iframe src="file:///etc/passwd"></iframe>',
      '<script src="file:///etc/passwd"></script>',
    ].join('')
    const css = `@import url("http://127.0.0.1:${spy.port}/import.css"); h1 { background: url("http://127.0.0.1:${spy.port}/bg") }`
    const r = await marker.post(web({ html, css, js: `fetch("http://127.0.0.1:${spy.port}/js")` }))
    assert.deepEqual(passes(r), [true])
    await new Promise((resolve) => setTimeout(resolve, 500))
    assert.deepEqual(spy.hits, [])
  })

  test('script-created changes to the page are ignored (scripts do not run)', async () => {
    const r = await marker.post(web({ html: '<p>x</p><script>document.body.innerHTML="<h1>made by script</h1>"</script>', css: '', js: '' }))
    assert.deepEqual(passes(r), [false])
  })

  test('absurdly nested html is contained', async () => {
    const html = '<div>'.repeat(3_500)
    const r = await marker.post(web({ html, css: '', js: '' }))
    assert.equal(r.status, 200)
    assert.deepEqual(passes(r), [false])
    assert.equal(r.body.contained, 'crash')
    await stillHealthy()
  })
})

describe('layer two: if Python ever got a JavaScript handle (hardening switched off on purpose)', () => {
  // The Python-level blocking is best effort. These tests turn it OFF and show what the process
  // around it still refuses. They call the sandbox directly: the HTTP API cannot switch hardening off.
  const probe = [
    'import js',
    'p = js.process',
    'def attempt(label, fn):',
    '    try:',
    '        r = fn(); print("ALLOWED", label, str(r)[:50])',
    '    except BaseException as e:',
    '        print("DENIED", label)',
    'attempt("function-constructor", lambda: js.Function("return 1")())',
    'attempt("eval", lambda: js.eval("1+1"))',
    'attempt("fetch", lambda: js.fetch("http://127.0.0.1:%d/js-fetch"))',
    'attempt("websocket", lambda: js.WebSocket.new("ws://127.0.0.1:%d/"))',
    'fs = p.getBuiltinModule("node:fs")',
    'attempt("write", lambda: fs.writeFileSync("/tmp/marker-pwned", "x"))',
    'attempt("mkdir", lambda: fs.mkdirSync("/tmp/marker-pwned-dir"))',
    'attempt("read-etc", lambda: fs.readFileSync("/etc/passwd"))',
    'attempt("read-root", lambda: fs.readdirSync("/root"))',
    'attempt("spawn", lambda: p.getBuiltinModule("node:child_process").execSync("id"))',
    'attempt("worker", lambda: p.getBuiltinModule("node:worker_threads"))',
    'attempt("net", lambda: p.getBuiltinModule("node:net"))',
    'attempt("http", lambda: p.getBuiltinModule("node:http"))',
    'attempt("binding", lambda: p.binding("tcp_wrap"))',
    'attempt("dlopen", lambda: p.dlopen({}, "/lib/x86_64-linux-gnu/libc.so.6"))',
    'attempt("kill-parent", lambda: p.kill(p.ppid, "SIGKILL"))',
    'attempt("exit-code", lambda: setattr(p, "exitCode", 0))',
    'print("ENV", js.JSON.stringify(p.env))',
  ].join('\n')

  test('no code generation, no network, no file writes, no processes, no workers, no signals, empty environment', async () => {
    const { runSandboxed } = await import('../src/sandbox.mjs')
    const denied = ['function-constructor', 'eval', 'fetch', 'websocket', 'write', 'mkdir', 'read-etc', 'read-root', 'spawn', 'worker', 'net', 'http', 'binding', 'dlopen', 'kill-parent']
    const code = probe.replaceAll('%d', String(spy.port))
    const tests = [
      ...denied.map((n) => ({ label: `${n} denied`, stdoutMatches: `^DENIED ${n}$` })),
      { label: 'env empty', stdoutIncludes: 'ENV {}' },
    ]
    const outcome = await runSandboxed({ runtime: 'python', code, tests }, marker.cfg, { options: { skipHardening: true } })
    assert.equal(outcome.kind, 'ok', JSON.stringify(outcome))
    const byLabel = Object.fromEntries(outcome.result.results.map((r) => [r.label, r.pass]))
    assert.deepEqual(byLabel, Object.fromEntries(tests.map((t) => [t.label, true])), JSON.stringify(outcome.result))
    assert.equal(existsSync('/tmp/marker-pwned'), false)
    assert.equal(existsSync('/tmp/marker-pwned-dir'), false)
    assert.deepEqual(spy.hits, [])
    await stillHealthy()
  })
})
