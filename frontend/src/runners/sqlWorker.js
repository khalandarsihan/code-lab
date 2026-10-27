// Runs inside a Web Worker so the page never freezes while SQLite works.
import initSqlJs from 'sql.js/dist/sql-wasm.js'
import { createDatabase, describeSchema, previewTable, runForDisplay, runStatements, checkSql } from './sqlEngine.js'

let SQL = null
let db = null // the student's live database for the current lesson

self.onmessage = async ({ data }) => {
  const { id, type } = data
  try {
    if (type === 'init') {
      // The WebAssembly file is served from our own app (public/sql-wasm.wasm), never from a CDN.
      SQL = await initSqlJs({ locateFile: () => data.wasmUrl })
      self.postMessage({ id, type: 'ready' })
    } else if (type === 'load') {
      db?.close()
      db = createDatabase(SQL, data.sql)
      for (const p of data.prior ?? []) runStatements(db, p) // per-task reset: the earlier tasks' solutions are applied again
      self.postMessage({ id, type: 'result', schema: describeSchema(db) })
    } else if (type === 'run') {
      self.postMessage({ id, type: 'result', ...runForDisplay(db, data.code) })
    } else if (type === 'preview') {
      self.postMessage({ id, type: 'result', preview: previewTable(db, data.table) })
    } else if (type === 'check') {
      self.postMessage({ id, type: 'result', ...checkSql(SQL, data) })
    }
  } catch (e) {
    self.postMessage({ id, type: 'failed', message: String(e?.message ?? e) })
  }
}
