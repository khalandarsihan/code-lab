// SQL engine: runs student SQL and checks on ANY initialised sql.js module.
// Used by the web worker in the browser and by verify-lessons in Node, so
// lessons are verified with exactly the code students use.
import { compareResults, valueKey } from './sqlCompare.js'
import { mysqlMessage, mysqlSeed, planStatement, setupMysql, splitStatements } from './mysqlCompat.js'

const MAX_ROWS_KEPT = 5000 // safety cap for one result set
export const MAX_ROWS_SHOWN = 200

/**
 * Limits for one run of the student's code. A query that produces more rows than `maxRows`, or runs longer than
 * `maxMillis` between rows, is stopped with a friendly message (an accidental cross join, a recursive CTE with no end).
 * A single step that never returns a row (e.g. COUNT(*) over a cross join) cannot be interrupted from here: the browser
 * restarts its worker after a time limit, and the marker kills the whole job.
 */
export const DEFAULT_LIMITS = { maxRows: 20000, maxMillis: 3000 }

// ---- databases ---------------------------------------------------------

/** A fresh database built from the text of a .sql file. */
export function createDatabase(SQL, sqlText) {
  const db = new SQL.Database()
  db.run(mysqlSeed(sqlText))
  db.run('PRAGMA foreign_keys = ON')
  setupMysql(db, sqlText) // only when the file starts with "-- mysql:"; see mysqlCompat.js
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
  [/no such function: (.+)/i, (m) => `There is no function called ${m[1]}. Check the spelling.`],
  [/No database selected/i, () => 'Choose a database first: USE databasename; (SHOW DATABASES; lists them, CREATE DATABASE databasename; makes a new one).'],
  [/Unknown database '(.+)'/i, (m) => `There is no database called ${m[1]}. Make it with CREATE DATABASE ${m[1]}; or check the spelling with SHOW DATABASES;`],
  [/database exists/i, () => 'That database is already there. Use it with USE databasename;'],
  [/Multiple primary key/i, () => 'A table can have only one primary key. A composite key lists all its columns in one ADD PRIMARY KEY (a, b).'],
  [/Cannot add foreign key constraint/i, () => 'Create the referenced table first, and point at its primary key column (same data type and size).'],
  [/UNIQUE constraint failed/i, () => 'That value is already in the table, but this column must be different for every row (like an ID).'],
  [/FOREIGN KEY constraint failed/i, () => 'A foreign key must point to a row that exists. Check the ID you used, or whether other rows still use this row.'],
  [/NOT NULL constraint failed: (.+)/i, (m) => `The column ${m[1]} cannot be empty. Give it a value.`],
  [/table (.+) already exists/i, (m) => `A table called ${m[1]} is already there. Pick another name, or press Reset database.`],
  [/(\d+) values for (\d+) columns|has (\d+) columns but (\d+) values/i, () => 'The number of values does not match the number of columns. Count them!'],
  [/SELECTs to the left and right of (\w+) do not have the same number of result columns/i, (m) => `Both sides of ${m[1]} must give the same number of columns. Count the columns in each SELECT.`],
  [/ORDER BY term does not match any column/i, () => 'With UNION, INTERSECT or EXCEPT, ORDER BY can only use column names (or numbers) from the first SELECT, and it goes once, at the very end.'],
  [/no such savepoint|cannot (commit|rollback) - no transaction is active/i, () => 'There is no transaction open. A transaction starts with BEGIN and ends with COMMIT or ROLLBACK.'],
  [/cannot start a transaction within a transaction/i, () => 'A transaction is already open. Finish it with COMMIT or ROLLBACK before BEGIN again, or press Reset database.'],
  [/CHECK constraint failed/i, () => 'The value breaks a CHECK rule that the table was created with. Look at the rule in the table definition.'],
  [/syntax error/i, () => 'SQLite got confused here. Check: a comma between column names (but not before FROM), a missing word such as FROM or WHERE, and the spelling of each word.'],
]

/** { message, tip } - the SQLite message plus a plain-English tip for common mistakes. */
export function friendlySqlError(err, db = null) {
  const message = String(err?.message ?? err).replace(/^Error:\s*/, '')
  const shown = db?.mysql ? mysqlMessage(message, db) : message // MySQL lessons show MySQL's wording
  for (const [pattern, tip] of TIPS) {
    const m = pattern.exec(message)
    if (m) return { message: shown, tip: tip(m) }
  }
  return { message: shown, tip: null }
}

// ---- running statements ------------------------------------------------

class LimitError extends Error {
  constructor(kind, limit) {
    super(kind)
    this.kind = kind
    this.limit = limit
  }

  friendly() {
    const tip = 'Look for a JOIN with no ON condition (every row meets every row), or a recursive query with no rule that makes it stop. Add an ON, a WHERE or a LIMIT.'
    return this.kind === 'rows'
      ? { message: `Your query was stopped: it made more than ${this.limit.toLocaleString('en')} rows.`, tip, limit: 'rows' }
      : { message: `Your query was stopped: it ran for more than ${this.limit / 1000} seconds.`, tip, limit: 'time' }
  }
}

const CHANGING = /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i

/**
 * Run every statement in `code` in order, stopping at the first error.
 * Returns { log, last, error } where
 *   log   = [{ sql, kind: 'rows'|'changes'|'ok', rowCount, changes }]  (one per statement)
 *   last  = the last SELECT's { columns, rows } (rows capped), or null
 *   error = { message, tip, sql } or null
 */
export function runStatements(db, code, limits = DEFAULT_LIMITS) {
  const { maxRows = DEFAULT_LIMITS.maxRows, maxMillis = DEFAULT_LIMITS.maxMillis } = limits
  const started = Date.now()
  const log = []
  let last = null
  let error = null
  let current = ''

  // One statement SQLite has prepared: read its rows, or step it once.
  const execute = (stmt) => {
    const columns = stmt.getColumnNames()
    if (columns.length > 0) {
      const rows = []
      let total = 0
      while (stmt.step()) {
        total++
        if (rows.length < MAX_ROWS_KEPT) rows.push(stmt.get())
        if (total > maxRows) throw new LimitError('rows', maxRows)
        if (total % 500 === 0 && Date.now() - started > maxMillis) throw new LimitError('time', maxMillis)
      }
      last = { columns, rows, total }
      log.push({ sql: current, kind: 'rows', rowCount: total })
    } else {
      stmt.step()
      if (CHANGING.test(current)) log.push({ sql: current, kind: 'changes', changes: db.getRowsModified() })
      else log.push({ sql: current, kind: 'ok' })
    }
  }

  try {
    if (db.mysql) {
      // A MySQL lesson: MySQL-only statements are carried out by mysqlCompat, everything else is run by SQLite.
      for (const text of splitStatements(code)) {
        current = text
        const plan = planStatement(db, text)
        if (plan.rows) {
          last = { columns: plan.rows.columns, rows: plan.rows.rows, total: plan.rows.rows.length }
          log.push({ sql: current, kind: 'rows', rowCount: last.total })
        } else if (plan.done) {
          log.push({ sql: current, kind: 'ok' })
        } else {
          const stmt = db.prepare(plan.sql)
          try {
            execute(stmt)
          } finally {
            stmt.free?.()
          }
          plan.after?.()
        }
      }
    } else {
      for (const stmt of db.iterateStatements(code)) {
        current = stmt.getSQL().trim()
        try {
          execute(stmt)
        } finally {
          stmt.free?.()
        }
      }
    }
  } catch (e) {
    error = e instanceof LimitError ? { ...e.friendly(), sql: current } : { ...friendlySqlError(e, db), sql: current }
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

// ---- database state checks (after CREATE TABLE / INDEX / VIEW / TRIGGER) -------------------------------

const lower = (v) => String(v).toLowerCase()
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x))

/** Everything schemaHas can look at: tables (columns, keys), indexes, views, triggers. All names are lower-case. */
export function readStructure(db) {
  const master = rowsOf(db, "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'")
  const tables = {}
  for (const [type, name, , sql] of master) {
    if (type !== 'table') continue
    const key = lower(name)
    const cols = rowsOf(db, `PRAGMA table_info(${q(name)})`)
    const fks = rowsOf(db, `PRAGMA foreign_key_list(${q(name)})`)
    tables[key] = {
      columns: cols.map((c) => lower(c[1])),
      types: Object.fromEntries(cols.map((c) => [lower(c[1]), lower(c[2] || '')])),
      notNull: cols.filter((c) => c[3] || c[5] > 0).map((c) => lower(c[1])),
      primaryKey: cols.filter((c) => c[5] > 0).sort((a, b) => a[5] - b[5]).map((c) => lower(c[1])),
      foreignKeys: fks.map((f) => ({ column: lower(f[3]), table: lower(f[2]), to: lower(f[4] ?? '') })),
      hasCheck: /\bCHECK\s*\(/i.test(stripSql(sql ?? '')),
      defaults: cols.filter((c) => c[4] !== null && c[4] !== undefined).map((c) => lower(c[1])),
      indexes: [],
    }
  }
  const indexes = []
  for (const [type, name, tbl] of master) {
    if (type !== 'index') continue
    const list = rowsOf(db, `PRAGMA index_list(${q(tbl)})`).find((r) => r[1] === name)
    const columns = rowsOf(db, `PRAGMA index_info(${q(name)})`).sort((a, b) => a[0] - b[0]).map((r) => lower(r[2]))
    indexes.push({ name: lower(name), table: lower(tbl), columns, unique: !!list?.[2] })
  }
  // A UNIQUE column or table constraint (and a primary key that is not the rowid) is an automatic index.
  for (const t of Object.keys(tables)) {
    for (const r of rowsOf(db, `PRAGMA index_list(${q(t)})`)) {
      if (indexes.some((i) => i.name === lower(r[1]))) continue
      const columns = rowsOf(db, `PRAGMA index_info(${q(r[1])})`).sort((a, b) => a[0] - b[0]).map((x) => lower(x[2]))
      indexes.push({ name: lower(r[1]), table: t, columns, unique: !!r[2], auto: true })
    }
  }
  return {
    tables,
    indexes,
    views: master.filter((m) => m[0] === 'view').map((m) => lower(m[1])),
    triggers: master.filter((m) => m[0] === 'trigger').map((m) => lower(m[1])),
  }
}

/**
 * schemaHas: { tables, views, triggers, columns, lacksColumns, types, primaryKey, notNull, unique, foreignKeys, indexes, checkOn,
 *              minTables, maxTables, everyTableHasPrimaryKey, minForeignKeys }
 * Returns null when the structure matches, or a short message about the first thing that does not (it names what the
 * lesson asked for, never a reference answer).
 */
export function checkStructure(db, spec) {
  const st = readStructure(db)
  const names = Object.keys(st.tables)
  const T = (t) => st.tables[lower(t)]
  for (const t of spec.tables ?? []) if (!T(t)) return `There is no table called ${t}. Your tables: ${names.join(', ') || 'none'}.`
  for (const v of spec.views ?? []) if (!st.views.includes(lower(v))) return `There is no view called ${v}.`
  for (const v of spec.triggers ?? []) if (!st.triggers.includes(lower(v))) return `There is no trigger called ${v}.`
  for (const [t, cols] of Object.entries(spec.columns ?? {})) {
    if (!T(t)) return `There is no table called ${t}.`
    const missing = cols.filter((c) => !T(t).columns.includes(lower(c)))
    if (missing.length) return `Table ${t} has no column called ${missing[0]}. Its columns: ${T(t).columns.join(', ')}.`
  }
  for (const [t, cols] of Object.entries(spec.lacksColumns ?? {})) {
    if (!T(t)) return `There is no table called ${t}.`
    const found = cols.filter((c) => T(t).columns.includes(lower(c)))
    if (found.length) return `Table ${t} should not have a column called ${found[0]}: that fact belongs in another table.`
  }
  for (const [t, types] of Object.entries(spec.types ?? {})) {
    if (!T(t)) return `There is no table called ${t}.`
    for (const [c, ty] of Object.entries(types)) {
      if (!(T(t).types[lower(c)] ?? '').includes(lower(ty))) return `Column ${t}.${c} should have type ${ty}.`
    }
  }
  for (const [t, cols] of Object.entries(spec.primaryKey ?? {})) {
    if (!T(t)) return `There is no table called ${t}.`
    if (!sameSet(T(t).primaryKey, cols.map(lower))) return `The primary key of ${t} is not what the task asks for.`
  }
  for (const [t, cols] of Object.entries(spec.notNull ?? {})) {
    if (!T(t)) return `There is no table called ${t}.`
    const missing = cols.filter((c) => !T(t).notNull.includes(lower(c)))
    if (missing.length) return `Column ${t}.${missing[0]} should be NOT NULL.`
  }
  for (const [t, groups] of Object.entries(spec.unique ?? {})) {
    if (!T(t)) return `There is no table called ${t}.`
    for (const g of groups) {
      const want = g.map(lower)
      const ok = st.indexes.some((i) => i.table === lower(t) && i.unique && sameSet(i.columns, want)) || sameSet(T(t).primaryKey, want)
      if (!ok) return `${t}(${g.join(', ')}) should be UNIQUE.`
    }
  }
  for (const f of spec.foreignKeys ?? []) {
    if (!T(f.table)) return `There is no table called ${f.table}.`
    const [rt, rc] = String(f.references).toLowerCase().split('.')
    const hit = T(f.table).foreignKeys.some((k) => k.column === lower(f.column) && k.table === rt && (!rc || k.to === rc || k.to === ''))
    if (!hit) return `${f.table}.${f.column} should be a FOREIGN KEY that points to ${f.references}.`
  }
  for (const i of spec.indexes ?? []) {
    const want = i.columns.map(lower)
    const hit = st.indexes.some((x) => !x.auto && x.table === lower(i.table) && x.columns.join() === want.join() && (!i.unique || x.unique))
    if (!hit) return `There is no ${i.unique ? 'unique ' : ''}index on ${i.table}(${i.columns.join(', ')}).`
  }
  for (const [t, cols] of Object.entries(spec.defaults ?? {})) {
    if (!T(t)) return `There is no table called ${t}.`
    const missing = cols.filter((c) => !T(t).defaults.includes(lower(c)))
    if (missing.length) return `Column ${t}.${missing[0]} should have a DEFAULT value.`
  }
  for (const t of spec.checkOn ?? []) if (!T(t)?.hasCheck) return `Table ${t} needs a CHECK constraint.`
  if (spec.minTables !== undefined && names.length < spec.minTables) return `Your database has ${names.length} table${names.length === 1 ? '' : 's'}; this design needs at least ${spec.minTables}.`
  if (spec.maxTables !== undefined && names.length > spec.maxTables) return `Your database has ${names.length} tables; this design needs at most ${spec.maxTables}.`
  if (spec.everyTableHasPrimaryKey) {
    const bad = names.find((n) => T(n).primaryKey.length === 0)
    if (bad) return `Table ${bad} has no primary key.`
  }
  if (spec.minForeignKeys !== undefined) {
    const n = names.reduce((sum, t) => sum + T(t).foreignKeys.length, 0)
    if (n < spec.minForeignKeys) return `Your tables have ${n} foreign key${n === 1 ? '' : 's'}; this design needs at least ${spec.minForeignKeys}.`
  }
  return null
}

/** The plan lines SQLite gives for a query, e.g. "SEARCH students USING INDEX idx_class (class_id=?)". */
export function queryPlan(db, sql) {
  const query = sql.replace(/;\s*$/, '').replace(/^\s*EXPLAIN\s+(QUERY\s+PLAN\s+)?/i, '') // a student may have run the EXPLAIN themselves
  return rowsOf(db, `EXPLAIN QUERY PLAN ${query}`).map((r) => String(r[3]))
}

/** Where the last top-level ORDER BY clause of a query starts and ends: [from, to], or null. */
function orderByRange(query) {
  const text = query.replace(/;\s*$/, '')
  let depth = 0
  let from = -1
  let to = text.length
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < text.length && !(text[i] === c && text[i + 1] !== c); i++) if (text[i] === c) i++
    } else if (c === '(') depth++
    else if (c === ')') depth--
    else if (depth === 0 && /[Oo]/.test(c) && /^ORDER\s+BY\b/i.test(text.slice(i)) && !/\w/.test(text[i - 1] ?? ' ')) {
      from = i
      to = text.length
    } else if (depth === 0 && from !== -1 && /^LIMIT\b/i.test(text.slice(i)) && !/\w/.test(text[i - 1] ?? ' ')) {
      to = i
      break
    }
  }
  return from === -1 ? null : { text, to }
}

/**
 * Is a query's answer fixed? Without ORDER BY, the rows are compared as a set when SQLite scans in the opposite direction
 * (`reverse_unordered_selects`), which exposes LIMIT with no ORDER BY. With ORDER BY, the query is run twice more with every
 * output column added as a tie-breaker, ascending and descending: if the two differ, rows that tie on the ORDER BY keys
 * can come out in either order (or a LIMIT cuts between them). Used by verify-lessons.
 */
export function resultIsStable(SQL, dbSql, prior, query) {
  const rowsOf2 = (sql, reverse) => {
    const db = createDatabase(SQL, dbSql)
    try {
      for (const p of prior) runStatements(db, p)
      if (reverse) db.run('PRAGMA reverse_unordered_selects = ON')
      const r = runStatements(db, sql)
      return r.last ? r.last : null
    } finally {
      db.close()
    }
  }
  const key = (row) => JSON.stringify(row.map(valueKey))
  const range = hasOrderBy(query) ? orderByRange(query) : null
  if (!range) {
    const a = rowsOf2(query, false)
    const b = rowsOf2(query, true)
    return !!a && !!b && a.rows.map(key).sort().join('|') === b.rows.map(key).sort().join('|')
  }
  const first = rowsOf2(query, false)
  if (!first) return false
  const ords = first.columns.map((_, i) => i + 1)
  const variant = (dir) => range.text.slice(0, range.to) + ', ' + ords.map((n) => `${n} ${dir}`).join(', ') + ' ' + range.text.slice(range.to)
  const up = rowsOf2(variant('ASC'), false)
  const down = rowsOf2(variant('DESC'), false)
  return !!up && !!down && up.rows.map(key).join('|') === down.rows.map(key).join('|') && up.rows.map(key).join('|') === first.rows.map(key).join('|')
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
export function checkSql(SQL, { dbSql, prior = [], code, tests, limits }) {
  const base = createDatabase(SQL, dbSql)
  const stu = createDatabase(SQL, dbSql)
  try {
    for (const p of prior) {
      runStatements(base, p)
      runStatements(stu, p)
    }
    const run = runStatements(stu, code, limits)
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
          // One query or a list of them: the read-only queries are run on the student's database after their statements.
          for (const spec of asList(t.afterQuery)) {
            const after = runStatements(stu, spec.query)
            if (after.error || !after.last) return fail()
            const cmp = compareResults(
              { columns: after.last.columns, rows: spec.expected },
              after.last,
              { ignoreRowOrder: spec.ignoreRowOrder ?? true, ignoreColumnNames: true },
            )
            if (!cmp.equal) return fail(cmp.detail)
          }
        }
        if (t.schemaHas !== undefined) {
          const problem = checkStructure(stu, t.schemaHas)
          if (problem) return fail(problem)
        }
        if (t.planIncludes !== undefined || t.planExcludes !== undefined) {
          const lastSelect = [...run.log].reverse().find((e) => e.kind === 'rows')
          if (!lastSelect) return fail('Your code did not give back a table of results.')
          const plan = queryPlan(stu, lastSelect.sql).join(' | ').toLowerCase()
          if (t.planIncludes !== undefined && !asList(t.planIncludes).every((k) => plan.includes(k.toLowerCase()))) return fail(`SQLite's plan for your query: ${plan}.`)
          if (t.planExcludes !== undefined && asList(t.planExcludes).some((k) => plan.includes(k.toLowerCase()))) return fail(`SQLite's plan for your query: ${plan}.`)
        }
        if (t.rowsChanged !== undefined) {
          const n = run.log.filter((e) => e.kind === 'changes').reduce((sum, e) => sum + e.changes, 0)
          const { min, max } = typeof t.rowsChanged === 'number' ? { min: t.rowsChanged, max: t.rowsChanged } : t.rowsChanged
          if ((min !== undefined && n < min) || (max !== undefined && n > max)) return fail(`Your statements changed ${n} row${n === 1 ? '' : 's'}.`)
        }
        if (t.dataUnchanged !== undefined) {
          // The tables listed must hold exactly what they held before: for "look first, do not change anything" tasks.
          for (const table of asList(t.dataUnchanged)) {
            const was = runStatements(base, `SELECT * FROM ${q(table)}`).last
            const now = runStatements(stu, `SELECT * FROM ${q(table)}`).last
            if (!was || !now || !compareResults(was, now).equal) return fail(`The table ${table} was changed. This task only looks: use SELECT.`)
          }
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
