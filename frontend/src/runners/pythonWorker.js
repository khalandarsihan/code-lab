// Runs inside a Web Worker so the page never freezes while Python works.
import { setupEngine, runProgram, checkProgram } from './pythonEngine.js'

let pyodide = null

self.onmessage = async ({ data }) => {
  const { id, type } = data
  try {
    if (type === 'init') {
      // Pyodide is served from our own app (public/pyodide), never from a CDN.
      const { loadPyodide } = await import(/* @vite-ignore */ data.baseUrl + 'pyodide.mjs')
      pyodide = await loadPyodide({ indexURL: data.baseUrl })
      setupEngine(pyodide)
      self.postMessage({ id, type: 'ready' })
    } else if (type === 'run') {
      const res = await runProgram(pyodide, data.code, data.stdin)
      res.ns.destroy()
      self.postMessage({ id, type: 'result', output: res.output, error: res.error })
    } else if (type === 'check') {
      const res = await checkProgram(pyodide, data.code, data.tests)
      self.postMessage({ id, type: 'result', ...res })
    }
  } catch (e) {
    self.postMessage({ id, type: 'failed', message: String(e?.message ?? e) })
  }
}
