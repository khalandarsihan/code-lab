// SQL engine: runs student SQL and checks on ANY initialised sql.js module.
// Used by the web worker in the browser and by verify-lessons in Node, so
// lessons are verified with exactly the code students use.
import { compareResults } from './sqlCompare.js'

const MAX_ROWS_KEPT = 5000 // safety cap for one result set
export const MAX_ROWS_SHOWN = 200

// ---- databases ---------------------------------------------------------

/** A fresh database built from the text of a .sql file. */
export function createDatabase(SQL, sqlText) {
  const db = new SQL.Database()
  db.run(sqlText)
  db.run('PRAGMA foreign_keys = ON')
  return db
}

const q = (name) => '"' + String(name).replace(/"/g, '""') + '"'

function rowsOf(db, sql) {
  const res = db.exec(sql)
  return res.length ? res[0].values : []
}

/** Tables and columns: [{ name, columns: [{ name, type, pk, notNull, references }] }] */
export function describeSchema(db) {
  const tables = rowsOf(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  return tables.map(([name]) => {
    const fks = rowsOf(db, `PRAGMA foreign_key_list(${q(name)})`)
    const refs = new Map(fks.map((f) => [f[3], `${f[2]}.${f[4]}`]))
    const columns = rowsOf(db, `PRAGMA table_info(${q(name)})`).map((c) => ({
      name: c[1],
      type: c[2] || '',
      notNull: !!c[3],
      pk: c[5] > 0,
      references: refs.get(c[1]) ?? null,
    }))
    return { name, columns }
  })
}

export function previewTable(db, table) {
  const res = db.exec(`SELECT * FROM ${q(table)} LIMIT 5`)
  if (res.length) return { columns: res[0].columns, rows: res[0].values }
  const cols = rowsOf(db, `PRAGMA table_info(${q(table)})`).map((c) => c[1])
  return { columns: cols, rows: [] }
}

// ---- friendly errors ---------------------------------------------------

const TIPS = [
  [/no such column: (.+)/i, (m) => `There is no column called ${m[1]}. Check the spelling in the Database panel. If it is text, put it in quotes.`],
  [/no such table: (.+)/i, (m) => `There is no table called ${m[1]}. Check the spelling in the Database panel.`],
  [/unrecognized token|unterminated|incomplete input/i, () => 'A quote mark is probably missing. Text needs a quote at the start and at the end, like \'Kochi\'.'],
  [/ambiguous column name: (.+)/i, (m) => `More than one table has a column called ${m[1]}. Put the table name first, like students.${m[1]}.`],
  [/aggregate functions are not allowed in the WHERE|misuse of aggregate/i, () => 'WHERE cannot use COUNT, SUM or AVG. Use HAVING after GROUP BY instead.'],
  [/no such function: (.+)/i, (m) => `SQLite does not know a function called ${m[1]}. Check the spelling.`],
  [/UNIQUE constraint failed/i, () => 'That value is already in the table, but this column must be different for every row (like an ID).'],
  [/FOREIGN KEY constraint failed/i, () => 'A foreign key must point to a row that exists. Check the ID you used, or whether other rows still use this row.'],
  [/NOT NULL constraint failed: (.+)/i, (m) => `The column ${m[1]} cannot be empty. Give it a value.`],
  [/table (.+) already exists/i, (m) => `A table called ${m[1]} is already there. Pick another name, or press Reset database.`],
  [/(\d+) values for (\d+) columns|has (\d+) columns but (\d+) values/i, () => 'The number of values does not match the number of columns. Count them!'],
  [/syntax error/i, () => 'SQLite got confused here. Check: a comma between column names (but not before FROM), a missing word such as FROM or WHERE, and the spelling of each word.'],
]

/** { message, tip } - the SQLite message plus a plain-English tip for common mistakes. */
export function friendlySqlError(err) {
  const message = String(err?.message ?? err).replace(/^Error:\s*/, '')
  for (const [pattern, tip] of TIPS) {
    const m = pattern.exec(message)
    if (m) return { message, tip: tip(m) }
  }
  return { message, tip: null }
}

// ---- running statements ------------------------------------------------

const CHANGING = /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i

/**
 * Run every statement in `code` in order, stopping at the first error.
 * Returns { log, last, error } where
 *   log   = [{ sql, kind: 'rows'|'changes'|'ok', rowCount, changes }]  (one per statement)
 *   last  = the last SELECT's { columns, rows } (rows capped), or null
 *   error = { message, tip, sql } or null
 */
export function runStatements(db, code) {
  const log = []
  let last = null
  let error = null
  let current = ''
  try {
    for (const stmt of db.iterateStatements(code)) {
      current = stmt.getSQL().trim()
      const columns = stmt.getColumnNames()
      if (columns.length > 0) {
        const rows = []
        let total = 0
        while (stmt.step()) {
          total++
          if (rows.length < MAX_ROWS_KEPT) rows.push(stmt.get())
        }
        last = { columns, rows, total }
        log.push({ sql: current, kind: 'rows', rowCount: total })
      } else {
        stmt.step()
        if (CHANGING.test(current)) log.push({ sql: current, kind: 'changes', changes: db.getRowsModified() })
        else log.push({ sql: current, kind: 'ok' })
      }
      stmt.free?.()
    }
  } catch (e) {
    error = { ...friendlySqlError(e), sql: current }
    last = null
  }
  return { log, last, error }
}

/** What the page shows after Run: the table is cut to the first MAX_ROWS_SHOWN rows. */
export function runForDisplay(db, code) {
  const { log, last, error } = runStatements(db, code)
  const result = last
    ? { columns: last.columns, rows: last.rows.slice(0, MAX_ROWS_SHOWN), total: last.total }
    : null
  return { log, result, error, schema: describeSchema(db) }
}

// ---- source checks -----------------------------------------------------

/** SQL with comments and the inside of quoted text removed, so keywords can be searched safely. */
export function stripSql(code) {
  let out = ''
  for (let i = 0; i < code.length; i++) {
    const c = code[i]
    const two = code.slice(i, i + 2)
    if (two === '--') {
      while (i < code.length && code[i] !== '\n') i++
      out += ' '
    } else if (two === '/*') {
      const end = code.indexOf('*/', i + 2)
      i = end === -1 ? code.length : end + 1
      out += ' '
    } else if (c === "'" || c === '"' || c === '`') {
      i++
      while (i < code.length) {
        if (code[i] === c) {
          if (code[i + 1] === c) i++ // doubled quote = a quote inside the text
          else break
        }
        i++
      }
      out += c + c
    } else out += c
  }
  return out
}

export function sourceHas(code, keyword) {
  const words = String(keyword).trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const body = words.join('\\s+')
  const re = new RegExp(`(?<![A-Za-z0-9_])${body}${/\w$/.test(keyword) ? '(?![A-Za-z0-9_])' : ''}`, 'i')
  return re.test(stripSql(code))
}

const asList = (v) => (Array.isArray(v) ? v : [v])

// ---- checking ----------------------------------------------------------

/** Does the reference query ask for a particular row order? */
const hasOrderBy = (query) => /\bORDER\s+BY\b/i.test(stripSql(query))

/**
 * Check a task. Builds two fresh databases from the lesson's .sql text:
 *   - a baseline, to run reference queries (expected results), and
 *   - the student's, to run the student's code,
 * each first replaying the solutions of the earlier tasks (`prior`).
 * Returns { results: [{ label, pass, hint, detail }], runError } - never the reference queries.
 */
export function checkSql(SQL, { dbSql, prior = [], code, tests }) {
  const base = createDatabase(SQL, dbSql)
  const stu = createDatabase(SQL, dbSql)
  try {
    for (const p of prior) {
      runStatements(base, p)
      runStatements(stu, p)
    }
    const run = runStatements(stu, code)
    const runError = run.error ? run.error.message : null
    const results = tests.map((t) => {
      const fail = (detail = null) => ({ label: t.label, pass: false, hint: t.hint ?? null, detail })
      const ok = { label: t.label, pass: true, hint: null, detail: null }
      if (run.error) return fail()
      try {
        if (t.sourceIncludes !== undefined && !asList(t.sourceIncludes).every((k) => sourceHas(code, k))) return fail()
        if (t.sourceExcludes !== undefined && asList(t.sourceExcludes).some((k) => sourceHas(code, k))) return fail()
        if (t.columnsEqual !== undefined) {
          const want = t.columnsEqual.map((c) => c.toLowerCase())
          const got = run.last?.columns.map((c) => c.toLowerCase())
          if (!got || got.length !== want.length || want.some((c, i) => c !== got[i])) {
            return fail(got ? `Your columns: ${run.last.columns.join(', ')}.` : 'Your code did not give back a table of results.')
          }
        }
        if (t.rowCount !== undefined) {
          const n = run.last?.total
          const { min, max } = typeof t.rowCount === 'number' ? { min: t.rowCount, max: t.rowCount } : t.rowCount
          if (n === undefined || (min !== undefined && n < min) || (max !== undefined && n > max)) {
            return fail(n === undefined ? 'Your code did not give back a table of results.' : `Your result has ${n} row${n === 1 ? '' : 's'}.`)
          }
        }
        if (t.resultEquals !== undefined) {
          const spec = t.resultEquals
          const ref = runStatements(base, spec.solutionQuery)
          if (ref.error || !ref.last) throw new Error('reference query failed: ' + (ref.error?.message ?? 'no result'))
          const cmp = compareResults(ref.last, run.last, {
            ignoreRowOrder: spec.ignoreRowOrder ?? !hasOrderBy(spec.solutionQuery),
            ignoreColumnNames: spec.ignoreColumnNames,
            ignoreColumnOrder: spec.ignoreColumnOrder,
          })
          if (!cmp.equal) return fail(cmp.detail)
        }
        if (t.afterQuery !== undefined) {
          const spec = t.afterQuery
          const after = runStatements(stu, spec.query)
          if (after.error || !after.last) return fail()
          const cmp = compareResults(
            { columns: after.last.columns, rows: spec.expected },
            after.last,
            { ignoreRowOrder: spec.ignoreRowOrder ?? true, ignoreColumnNames: true },
          )
          if (!cmp.equal) return fail(cmp.detail)
        }
      } catch (e) {
        return fail('This check could not run. Tell your teacher.')
      }
      return ok
    })
    return { results, runError }
  } finally {
    base.close()
    stu.close()
  }
}
