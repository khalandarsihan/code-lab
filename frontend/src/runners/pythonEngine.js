// Python engine: runs student code and checks on ANY Pyodide instance.
// Used by the web worker in the browser and by verify-lessons in Node,
// so lessons are verified with exactly the code students use.

const SETUP = `
import sys, io, os, shutil, tempfile
# 0 = no limit (the browser). The marker service sets a limit so a runaway print cannot fill memory.
_CL_OUTPUT_LIMIT = 0
class _CodeLabOutputLimit(BaseException):
    pass
class _CodeLabCapture(io.TextIOBase):
    def __init__(self, kind, log):
        super().__init__()
        self.kind = kind
        self.log = log
        self.size = 0
    def write(self, s):
        if _CL_OUTPUT_LIMIT:
            self.size += len(s)
            if self.size > _CL_OUTPUT_LIMIT:
                raise _CodeLabOutputLimit()
        self.log.append((self.kind, s))
        return len(s)
    def flush(self):
        pass
    def isatty(self):
        return False

_cl_home = os.getcwd()

def _cl_exec(code, ns):
    # Every run starts in a new, empty working folder (the in-browser file system) that is removed afterwards:
    # a file one run writes is never there for the next run, so file lessons and tests cannot depend on earlier runs.
    work = tempfile.mkdtemp(prefix='cl_')
    os.chdir(work)
    try:
        return _cl_run(code, ns)
    finally:
        os.chdir(_cl_home)
        shutil.rmtree(work, ignore_errors=True)

def _cl_run(code, ns):
    # Runs the student's code. Returns None, or (message, line) for the child.
    try:
        exec(compile(code, '<your code>', 'exec'), ns)
    except SystemExit:
        return None
    except _CodeLabOutputLimit:
        return ('Your program printed far too much output.', None)
    except BaseException as e:
        line = None
        if isinstance(e, SyntaxError):
            line = e.lineno
            return ('SyntaxError: ' + (e.msg or 'invalid syntax'), line)
        tb = e.__traceback__
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == '<your code>':
                line = tb.tb_lineno
            tb = tb.tb_next
        name = type(e).__name__
        if name == 'EOFError':
            return ('EOFError: your program asked for input() but the Program input box has no more lines.', line)
        text = str(e)
        return (name + (': ' + text if text else ''), line)
    return None
`

/** `outputLimit` (characters per stream) is only used by the marker service; the browser leaves it off. */
export function setupEngine(pyodide, { outputLimit = 0 } = {}) {
  pyodide.runPython(SETUP)
  if (outputLimit) pyodide.runPython(`_CL_OUTPUT_LIMIT = ${Number(outputLimit) | 0}`)
}

function stdinReader(text) {
  const lines = text === '' ? [] : text.replace(/\r/g, '').replace(/\n$/, '').split('\n')
  return () => (lines.length ? lines.shift() : undefined)
}

/**
 * Run a program once. Returns { output: [{stream, text}], stdout, error, ns }.
 * `ns` is the student's globals (a PyProxy) - call .destroy() when finished.
 */
export async function runProgram(pyodide, code, stdin = '') {
  const log = pyodide.runPython('_cl_log = []\n_cl_log')
  pyodide.runPython("sys.stdout = _CodeLabCapture('out', _cl_log)\nsys.stderr = _CodeLabCapture('err', _cl_log)")
  pyodide.setStdin({ stdin: stdinReader(stdin) })
  const ns = pyodide.globals.get('dict')()
  ns.set('__name__', '__main__')
  let error = null
  try {
    const res = pyodide.globals.get('_cl_exec')(code, ns)
    if (res) {
      const [message, line] = res.toJs()
      error = { message, line }
      res.destroy()
    }
  } catch (e) {
    error = { message: 'Something went wrong while running your code.', line: null }
  } finally {
    pyodide.runPython('sys.stdout = sys.__stdout__\nsys.stderr = sys.__stderr__')
    pyodide.setStdin({ stdin: () => undefined })
  }
  const output = log.toJs().map(([kind, text]) => ({ stream: kind, text }))
  log.destroy()
  const stdout = output.filter((o) => o.stream === 'out').map((o) => o.text).join('')
  return { output, stdout, error, ns }
}

const tidy = (s) => s.replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).join('\n').trim()
const asList = (v) => (Array.isArray(v) ? v : [v])

function evalTest(pyodide, test, run, code) {
  const out = run.stdout
  const outLower = out.toLowerCase()
  if (test.stdoutEquals !== undefined && tidy(out) !== tidy(test.stdoutEquals)) return false
  if (test.stdoutIncludes !== undefined && !asList(test.stdoutIncludes).every((s) => outLower.includes(String(s).toLowerCase()))) return false
  if (test.stdoutMatches !== undefined && !new RegExp(test.stdoutMatches, 'm').test(out)) return false
  if (test.minLines !== undefined && out.split('\n').filter((l) => l.trim() !== '').length < test.minLines) return false
  if (test.sourceIncludes !== undefined && !asList(test.sourceIncludes).every((s) => code.includes(s))) return false
  if (test.assert !== undefined) {
    try {
      const ok = pyodide.runPython(`bool((\n${test.assert}\n))`, { globals: run.ns })
      if (!ok) return false
    } catch {
      return false
    }
  }
  return true
}

/**
 * Run the student's code and evaluate a task's tests.
 * Tests with the same `stdin` share one run. Returns only label/pass/hint -
 * never the test definitions themselves.
 */
export async function checkProgram(pyodide, code, tests) {
  const groups = new Map()
  tests.forEach((t, i) => {
    const key = t.stdin ?? ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(i)
  })
  const results = new Array(tests.length)
  let runError = null
  for (const [stdin, indexes] of groups) {
    const run = await runProgram(pyodide, code, stdin)
    if (run.error && !runError) runError = (run.error.line ? `line ${run.error.line}: ` : '') + run.error.message
    for (const i of indexes) {
      const t = tests[i]
      const pass = evalTest(pyodide, t, run, code)
      results[i] = { label: t.label, pass, hint: pass ? null : t.hint ?? null }
    }
    run.ns.destroy()
  }
  return { results, runError }
}
