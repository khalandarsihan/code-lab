// Main-thread side of the SQL runner. Owns the worker, restarts it if a query
// runs too long, keeps the schema for the Database panel, and exposes the
// common runner interface (see runners/index.js).
import { appBase } from './appBase.js'

const RUN_LIMIT_MS = 5000
const CHECK_LIMIT_MS = 10000
export const TOO_LONG = 'Your query took too long - check for a join or loop that never finishes'

// Database files are bundled as text: src/databases/<id>.sql
const files = import.meta.glob('../databases/*.sql', { query: '?raw', import: 'default', eager: true })
export const databaseSql = (id) => files[`../databases/${id}.sql`]

export class SqlRunner {
  constructor() {
    this.status = 'idle' // idle | loading | ready | error
    this.version = 0
    this.listeners = new Set()
    this.worker = null
    this.ready = null
    this.nextId = 1
    this.queue = Promise.resolve()
    this.databaseId = null
    this.schema = []
  }

  getStatus = () => this.status
  getVersion = () => this.version
  getSchema = () => this.schema

  subscribe = (fn) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  notify() {
    this.version++
    this.listeners.forEach((fn) => fn())
  }

  setStatus(s) {
    if (this.status === s) return
    this.status = s
    this.notify()
  }

  /** Start loading SQLite in the background (safe to call many times). */
  warmUp() {
    if (this.ready) return this.ready
    this.setStatus('loading')
    const worker = new Worker(new URL('./sqlWorker.js', import.meta.url), { type: 'module' })
    this.worker = worker
    const wasmUrl = new URL('sql-wasm.wasm', appBase).href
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
        reject(new Error(e.message || 'The SQL worker could not start.'))
      }
      worker.postMessage({ id: 0, type: 'init', wasmUrl })
    })
    this.ready.catch(() => {})
    return this.ready
  }

  /** Kill the worker and begin a fresh one, with the database rebuilt. */
  restart() {
    this.worker?.terminate()
    this.worker = null
    this.ready = null
    this.warmUp()
    if (this.databaseId) this.enqueue(() => this.loadNow(this.databaseId))
  }

  async call(message, limitMs) {
    try {
      await this.warmUp()
    } catch {
      this.ready = null
      return { failed: 'SQL could not start. Check your connection and reload the page.' }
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

  async loadNow(databaseId, prior = []) {
    const sql = databaseSql(databaseId)
    if (!sql) {
      this.schema = []
      this.notify()
      return { failed: `Database "${databaseId}" was not found.` }
    }
    const res = await this.call({ type: 'load', sql, prior }, CHECK_LIMIT_MS)
    this.schema = res.schema ?? []
    this.notify()
    return res
  }

  /** Build the lesson's database fresh. Called when a lesson opens and by "Reset database" (`prior`: earlier tasks' solutions to apply). */
  loadDatabase(databaseId, prior = []) {
    this.databaseId = databaseId
    return this.enqueue(() => this.loadNow(databaseId, prior))
  }

  prepare(lesson) {
    if (lesson?.database) return this.loadDatabase(lesson.database)
  }

  run(code) {
    return this.enqueue(async () => {
      const res = await this.call({ type: 'run', code }, RUN_LIMIT_MS)
      if (res.timedOut) return { output: [], timedOut: true, error: null, sql: null }
      if (res.failed) return { output: [], error: { message: res.failed, line: null }, sql: null }
      if (res.schema) {
        this.schema = res.schema
        this.notify()
      }
      return { output: [], error: null, sql: { log: res.log, result: res.result, error: res.error } }
    })
  }

  preview(table) {
    return this.enqueue(async () => {
      const res = await this.call({ type: 'preview', table }, RUN_LIMIT_MS)
      return res.preview ?? null
    })
  }

  /** context = { lesson, taskIndex }: earlier tasks' solutions are replayed first. */
  check(code, tests, context) {
    return this.enqueue(async () => {
      const { lesson, taskIndex } = context
      // Local lessons carry `solution`; Frappe lessons carry `replay` (only for tasks that change data and are done).
      const prior = lesson.tasks.slice(0, taskIndex).map((t) => t.solution ?? t.replay).filter((p) => typeof p === 'string' && p) // (an activity's solution is an answer object, not SQL)
      const res = await this.call({ type: 'check', dbSql: databaseSql(lesson.database), prior, code, tests }, CHECK_LIMIT_MS)
      if (res.timedOut || res.failed) {
        const why = res.timedOut ? TOO_LONG : res.failed
        return { results: tests.map((t) => ({ label: t.label, pass: false, hint: null })), runError: why }
      }
      return { results: res.results, runError: res.runError }
    })
  }
}
