// Main-thread side of the Python runner. Owns the worker, restarts it if a
// program runs too long, and exposes the common runner interface.
import { appBase } from './appBase.js'

const TIME_LIMIT_MS = 5000
export const TOO_LONG = 'Your program ran too long - check for a loop that never ends'

export class PythonRunner {
  constructor() {
    this.status = 'idle' // idle | loading | ready | error
    this.listeners = new Set()
    this.worker = null
    this.ready = null
    this.nextId = 1
    this.queue = Promise.resolve()
  }

  getStatus = () => this.status

  subscribe = (fn) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  setStatus(s) {
    if (this.status === s) return
    this.status = s
    this.listeners.forEach((fn) => fn())
  }

  /** Start loading Python in the background (safe to call many times). */
  warmUp() {
    if (this.ready) return this.ready
    this.setStatus('loading')
    const worker = new Worker(new URL('./pythonWorker.js', import.meta.url), { type: 'module' })
    this.worker = worker
    const baseUrl = new URL('pyodide/', appBase).href
    this.ready = new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready') {
          this.setStatus('ready')
          resolve()
        } else if (data.type === 'failed') {
          this.setStatus('error')
          reject(new Error(data.message))
        }
      }
      worker.onerror = (e) => {
        this.setStatus('error')
        reject(new Error(e.message || 'The Python worker could not start.'))
      }
      worker.postMessage({ id: 0, type: 'init', baseUrl })
    })
    this.ready.catch(() => {})
    return this.ready
  }

  /** Kill the worker and begin a fresh one. */
  restart() {
    this.worker?.terminate()
    this.worker = null
    this.ready = null
    this.warmUp()
  }

  /** Send one job and wait for its answer, with a time limit. */
  async call(message, limitMs) {
    try {
      await this.warmUp()
    } catch (e) {
      this.ready = null
      return { failed: 'Python could not start. Check your connection and reload the page.' }
    }
    const worker = this.worker
    const id = this.nextId++
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.restart()
        resolve({ timedOut: true })
      }, limitMs)
      worker.onmessage = ({ data }) => {
        if (data.id !== id) return
        clearTimeout(timer)
        resolve(data.type === 'failed' ? { failed: data.message } : data)
      }
      worker.postMessage({ id, ...message })
    })
  }

  enqueue(job) {
    const next = this.queue.then(job, job)
    this.queue = next.catch(() => {})
    return next
  }

  run(code, { stdin = '' } = {}) {
    return this.enqueue(async () => {
      const res = await this.call({ type: 'run', code, stdin }, TIME_LIMIT_MS)
      if (res.timedOut) return { output: [], timedOut: true, error: null }
      if (res.failed) return { output: [], error: { message: res.failed, line: null } }
      return { output: res.output, error: res.error }
    })
  }

  check(code, tests) {
    return this.enqueue(async () => {
      const runs = new Set(tests.map((t) => t.stdin ?? '')).size
      const res = await this.call({ type: 'check', code, tests }, TIME_LIMIT_MS * Math.max(1, runs))
      if (res.timedOut || res.failed) {
        const why = res.timedOut ? TOO_LONG : res.failed
        return { results: tests.map((t) => ({ label: t.label, pass: false, hint: null })), runError: why }
      }
      return { results: res.results, runError: res.runError }
    })
  }
}
