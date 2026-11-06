// MySQL compatibility for the Second PUC lessons.
//
// The browser runs SQLite, the textbook teaches MySQL. A database file opts in with a first line
//     -- mysql: studentattendance        (a database is already chosen, as if USE had been typed)
//     -- mysql:                          (no database chosen yet: the student must CREATE DATABASE and USE it)
// Only then does this module act, so every other lesson keeps running on plain SQLite.
//
// What it adds: CREATE DATABASE / USE / SHOW DATABASES / SHOW TABLES / DESCRIBE, ALTER TABLE ... ADD PRIMARY KEY /
// ADD FOREIGN KEY / ADD UNIQUE / ADD column / MODIFY / CHANGE / DROP column / DROP PRIMARY KEY, text compared without
// regard to case (as MySQL does), the MySQL functions of the textbook (UCASE, MID, MOD, POWER, NOW, DAYNAME ...) and
// MySQL-style error messages. A "database" here is a name only: the lab keeps one set of tables.

const q = (name) => '"' + String(name).replace(/"/g, '""') + '"'
const lower = (s) => String(s).toLowerCase()
const MARK = /^\s*--\s*mysql\s*:[ \t]*([A-Za-z0-9_$]*)/i
const SYSTEM_DATABASES = ['information_schema', 'mysql', 'performance_schema', 'sys']

class MysqlError extends Error {}
const fail = (code, state, message) => new MysqlError(`ERROR ${code} (${state}): ${message}`)

// ---- opting in ---------------------------------------------------------

const CHAR_TYPE = /\b(?:VAR)?CHAR\s*\(\s*\d+\s*\)(?!\s+COLLATE)/gi

/** The text of a lab's .sql file as SQLite should run it: for a "-- mysql:" file the text columns compare without regard to case. */
export function mysqlSeed(sqlText) {
  return MARK.test(sqlText.split('\n', 1)[0] ?? '') ? sqlText.replace(CHAR_TYPE, '$& COLLATE NOCASE') : sqlText
}

/** Turn the compatibility layer on for `db` when the .sql text starts with the `-- mysql:` line. */
export function setupMysql(db, sqlText) {
  const m = MARK.exec(sqlText.split('\n', 1)[0] ?? '')
  if (!m) return false
  const seed = lower(m[1])
  db.mysql = { databases: new Set(seed ? [seed] : []), current: seed || null }
  registerFunctions(db)
  return true
}

// ---- functions ---------------------------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const pad = (n) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' (or a date-time) -> a UTC Date, or null when it is not a date. */
function toDate(v) {
  if (v === null || v === undefined) return null
  const m = /^\s*(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(String(v))
  if (!m) return null
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return Number.isNaN(d.getTime()) || d.getUTCMonth() !== +m[2] - 1 ? null : d
}

function mysqlRound(x, d = 0) {
  if (x === null || x === undefined) return null
  const n = Number(x)
  if (Number.isNaN(n)) return 0
  const f = 10 ** Math.trunc(Number(d))
  const r = Math.sign(n) * Math.round(Math.abs(n) * f + 1e-9) / f // half away from zero, like MySQL
  return Object.is(r, -0) ? 0 : r
}

function registerFunctions(db) {
  const f = (name, fn) => db.create_function(name, fn)
  // sql.js reads a function's argument count from fn.length, so each wrapper below has fixed parameters.
  const isNull = (v) => v === null || v === undefined
  const f1 = (name, fn) => f(name, (a) => (isNull(a) ? null : fn(a)))
  const f2 = (name, fn) => f(name, (a, b) => (isNull(a) || isNull(b) ? null : fn(a, b)))
  f1('UCASE', (s) => String(s).toUpperCase())
  f1('LCASE', (s) => String(s).toLowerCase())
  const mid = (s, pos, len) => {
    if (isNull(s) || isNull(pos) || (len !== undefined && isNull(len))) return null
    const str = String(s)
    let from = Math.trunc(pos)
    if (from === 0) return ''
    from = from > 0 ? from - 1 : str.length + from
    if (from < 0) return ''
    return len === undefined ? str.slice(from) : str.slice(from, from + Math.max(0, Math.trunc(len)))
  }
  f('MID', (s, p, l) => mid(s, p, l))
  f('SUBSTR', (s, p, l) => mid(s, p, l))
  f('SUBSTR', (s, p) => mid(s, p))
  f('SUBSTRING', (s, p, l) => mid(s, p, l))
  f('SUBSTRING', (s, p) => mid(s, p))
  f2('LEFT', (s, n) => String(s).slice(0, Math.max(0, Math.trunc(n))))
  f2('RIGHT', (s, n) => (n <= 0 ? '' : String(s).slice(-Math.trunc(n))))
  f2('POWER', (a, b) => Number(a) ** Number(b))
  f2('POW', (a, b) => Number(a) ** Number(b))
  f2('MOD', (a, b) => (Number(b) === 0 ? null : Number(a) % Number(b)))
  f1('SQRT', (a) => (Number(a) < 0 ? null : Math.sqrt(Number(a))))
  f('ROUND', (x) => mysqlRound(x))
  f('ROUND', (x, d) => mysqlRound(x, d))
  const now = () => {
    const t = new Date()
    return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`
  }
  f('NOW', now)
  f('SYSDATE', now)
  f('CURDATE', () => now().slice(0, 10))
  const part = (name, fn) => f(name, (v) => {
    const d = toDate(v)
    return d ? fn(d) : null
  })
  part('YEAR', (d) => d.getUTCFullYear())
  part('MONTH', (d) => d.getUTCMonth() + 1)
  part('DAY', (d) => d.getUTCDate())
  part('DAYOFMONTH', (d) => d.getUTCDate())
  part('MONTHNAME', (d) => MONTHS[d.getUTCMonth()])
  part('DAYNAME', (d) => DAYS[d.getUTCDay()])
  f('DATEDIFF', (a, b) => {
    const x = toDate(a)
    const y = toDate(b)
    return x && y ? Math.round((x - y) / 86400000) : null
  })
  f('DATABASE', () => db.mysql.current)
  // TRIM('.com' FROM email): remove the whole text from the ends (SQLite's trim(x, y) removes single characters).
  f('MYSQL_TRIM', (mode, rem, str) => {
    if (isNull(rem) || isNull(str)) return null
    let out = String(str)
    const r = String(rem)
    if (!r) return out
    if (mode !== 'TRAILING') while (out.startsWith(r)) out = out.slice(r.length)
    if (mode !== 'LEADING') while (out.endsWith(r)) out = out.slice(0, -r.length)
    return out
  })
}

// ---- splitting the student's code into statements ------------------------

/** The statements of `code`, split at the semicolons that are not inside quotes or comments. Comment-only pieces are dropped. */
export function splitStatements(code) {
  const out = []
  let cur = ''
  let live = false // the piece holds more than comments and spaces
  const push = () => {
    if (live) out.push(cur.trim())
    cur = ''
    live = false
  }
  for (let i = 0; i < code.length; i++) {
    const c = code[i]
    const two = code.slice(i, i + 2)
    if (two === '--' || c === '#') {
      const end = code.indexOf('\n', i)
      const stop = end === -1 ? code.length : end
      cur += code.slice(i, stop)
      i = stop - 1
    } else if (two === '/*') {
      const end = code.indexOf('*/', i + 2)
      const stop = end === -1 ? code.length : end + 2
      cur += code.slice(i, stop)
      i = stop - 1
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1
      while (j < code.length) {
        if (code[j] === '\\' && c !== '`') j++
        else if (code[j] === c) {
          if (code[j + 1] === c) j++
          else break
        }
        j++
      }
      cur += code.slice(i, j + 1)
      i = j
      live = true
    } else if (c === ';') {
      push()
    } else {
      cur += c
      if (!/\s/.test(c)) live = true
    }
  }
  push()
  return out
}

/** The statement with comments removed and white space made single, for matching its first words. */
function squash(sql) {
  let out = ''
  for (let i = 0; i < sql.length; i++) {
    const two = sql.slice(i, i + 2)
    if (two === '--' || sql[i] === '#') {
      while (i < sql.length && sql[i] !== '\n') i++
      out += ' '
    } else if (two === '/*') {
      const end = sql.indexOf('*/', i + 2)
      i = end === -1 ? sql.length : end + 1
      out += ' '
    } else out += sql[i]
  }
  return out.replace(/\s+/g, ' ').trim()
}

// ---- table models (for ALTER TABLE) ----------------------------------------

const rowsOf = (db, sql) => {
  const res = db.exec(sql)
  return res.length ? res[0].values : []
}

const tableNames = (db) => rowsOf(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((r) => r[0])

function findTable(db, name) {
  return tableNames(db).find((t) => lower(t) === lower(name)) ?? null
}

/** { name, columns: [{ name, type, notNull, dflt }], pk: [names], uniques: [[names]], fks: [{ cols, table, to }] } */
function readModel(db, table) {
  const info = rowsOf(db, `PRAGMA table_info(${q(table)})`)
  const columns = info.map((c) => ({ name: c[1], type: c[2] || 'TEXT', notNull: !!c[3], dflt: c[4] ?? null }))
  const pk = info.filter((c) => c[5] > 0).sort((a, b) => a[5] - b[5]).map((c) => c[1])
  const uniques = []
  for (const r of rowsOf(db, `PRAGMA index_list(${q(table)})`)) {
    if (r[3] !== 'u') continue
    uniques.push(rowsOf(db, `PRAGMA index_info(${q(r[1])})`).sort((a, b) => a[0] - b[0]).map((x) => x[2]))
  }
  const byId = new Map()
  for (const f of rowsOf(db, `PRAGMA foreign_key_list(${q(table)})`)) {
    const g = byId.get(f[0]) ?? { cols: [], table: f[2], to: [] }
    g.cols[f[1]] = f[3]
    g.to[f[1]] = f[4]
    byId.set(f[0], g)
  }
  return { name: table, columns, pk, uniques, fks: [...byId.values()] }
}

const isText = (type) => /char|text|clob/i.test(type)

function createSql(model, name = model.name) {
  const parts = model.columns.map((c) => {
    const notNull = c.notNull || model.pk.includes(c.name) // a primary key can never be NULL
    return `${q(c.name)} ${c.type}${isText(c.type) ? ' COLLATE NOCASE' : ''}${notNull ? ' NOT NULL' : ''}${c.dflt !== null ? ` DEFAULT ${c.dflt}` : ''}`
  })
  if (model.pk.length) parts.push(`PRIMARY KEY (${model.pk.map(q).join(', ')})`)
  for (const u of model.uniques) parts.push(`UNIQUE (${u.map(q).join(', ')})`)
  for (const f of model.fks) parts.push(`FOREIGN KEY (${f.cols.map(q).join(', ')}) REFERENCES ${q(f.table)}${f.to.every(Boolean) ? ` (${f.to.map(q).join(', ')})` : ''}`)
  return `CREATE TABLE ${q(name)} (${parts.join(', ')})`
}

/** Replace the table by a new one built from `model`; `fill` is [[newColumn, valueSql]] for columns that have no old data. */
function rebuild(db, oldName, model, fill = []) {
  const tmp = '__mysql_rebuild'
  const copied = model.columns.map((c) => c.name).filter((n) => !fill.some(([f]) => f === n))
  const oldCols = new Set(readModel(db, oldName).columns.map((c) => c.name))
  const from = copied.filter((n) => oldCols.has(n))
  const select = [...from.map(q), ...fill.map(([, v]) => v)]
  const into = [...from, ...fill.map(([n]) => n)].map(q)
  db.run('PRAGMA foreign_keys = OFF')
  try {
    db.run(`DROP TABLE IF EXISTS ${q(tmp)}`)
    db.run(createSql(model, tmp))
    try {
      db.run(`INSERT INTO ${q(tmp)} (${into.join(', ')}) SELECT ${select.join(', ')} FROM ${q(oldName)}`)
    } catch (e) {
      if (/UNIQUE constraint failed/i.test(String(e.message))) throw fail(1062, '23000', `Duplicate entry for the key. The rows already in the table break the new rule.`)
      if (/NOT NULL constraint failed/i.test(String(e.message))) throw fail(1138, '22004', 'Invalid use of NULL value: some rows already hold NULL there.')
      throw e
    }
    if (model.fks.length && rowsOf(db, `PRAGMA foreign_key_check(${q(tmp)})`).length) {
      throw fail(1452, '23000', 'Cannot add or update a child row: a foreign key constraint fails (a value in the table is not in the referenced table).')
    }
    db.run(`DROP TABLE ${q(oldName)}`)
    db.run(`ALTER TABLE ${q(tmp)} RENAME TO ${q(model.name)}`)
  } catch (e) {
    db.run(`DROP TABLE IF EXISTS ${q(tmp)}`)
    throw e
  } finally {
    db.run('PRAGMA foreign_keys = ON')
  }
}

// ---- ALTER TABLE -------------------------------------------------------------

const ID = '`?([A-Za-z_][A-Za-z0-9_$]*)`?'
const names = (list) => list.split(',').map((s) => s.trim().replace(/^`|`$/g, '')).filter(Boolean)

/** `INT NOT NULL DEFAULT 5` -> { type, notNull, dflt, unique } */
function columnDefinition(text) {
  const m = /^([A-Za-z]+(?:\s*\(\s*\d+(?:\s*,\s*\d+)?\s*\))?)\s*(.*)$/s.exec(text.trim())
  if (!m) throw fail(1064, '42000', `You have an error in your SQL syntax near '${text.trim()}'`)
  const rest = m[2]
  const dm = /\bDEFAULT\s+('(?:[^']|'')*'|"(?:[^"]|"")*"|[^\s,]+)/i.exec(rest)
  const dflt = dm ? (/^"/.test(dm[1]) ? `'${dm[1].slice(1, -1).replace(/'/g, "''")}'` : dm[1]) : null
  return {
    type: m[1].replace(/\s+/g, ''),
    notNull: /\bNOT\s+NULL\b/i.test(rest),
    dflt: dflt && /^null$/i.test(dflt) ? null : dflt,
    unique: /\bUNIQUE\b/i.test(rest),
  }
}

function alterTable(db, tableName, clause) {
  const table = findTable(db, tableName)
  if (!table) throw fail(1146, '42S02', `Table '${db.mysql.current ?? ''}.${tableName}' doesn't exist`)
  const model = readModel(db, table)
  const col = (n) => {
    const c = model.columns.find((x) => lower(x.name) === lower(n))
    if (!c) throw fail(1054, '42S22', `Unknown column '${n}' in 'table'`)
    return c
  }
  let m
  clause = clause.replace(/^ADD\s*\((\s*[A-Za-z_`][^()]*(?:\([^)]*\))?[^()]*)\)$/is, 'ADD $1')
  if ((m = /^ADD\s+PRIMARY\s+KEY\s*\(([^)]*)\)$/i.exec(clause))) {
    if (model.pk.length) throw fail(1068, '42000', 'Multiple primary key defined')
    model.pk = names(m[1]).map((n) => col(n).name)
  } else if ((m = /^ADD\s+(?:CONSTRAINT\s+\S+\s+)?FOREIGN\s+KEY\s*\(([^)]*)\)\s*REFERENCES\s+`?([A-Za-z_][A-Za-z0-9_$]*)`?\s*(?:\(([^)]*)\))?$/i.exec(clause))) {
    const ref = findTable(db, m[2])
    if (!ref) throw fail(1215, 'HY000', `Cannot add foreign key constraint: the table ${m[2]} does not exist yet`)
    const cols = names(m[1]).map((n) => col(n).name)
    const to = m[3] ? names(m[3]) : readModel(db, ref).pk
    const refModel = readModel(db, ref)
    if (!to.length || to.some((t) => !refModel.columns.some((c) => lower(c.name) === lower(t)))) throw fail(1215, 'HY000', 'Cannot add foreign key constraint: the referenced column does not exist')
    if (!to.every((t) => refModel.pk.some((p) => lower(p) === lower(t)))) throw fail(1215, 'HY000', 'Cannot add foreign key constraint: the referenced column must be a primary key')
    model.fks.push({ cols, table: ref, to: to.map((t) => refModel.columns.find((c) => lower(c.name) === lower(t)).name) })
  } else if ((m = /^ADD\s+UNIQUE(?:\s+(?:KEY|INDEX))?\s*\(([^)]*)\)$/i.exec(clause))) {
    model.uniques.push(names(m[1]).map((n) => col(n).name))
  } else if ((m = new RegExp(`^ADD\\s+(?:COLUMN\\s+)?${ID}\\s+(.+)$`, 'is').exec(clause))) {
    if (model.columns.some((c) => lower(c.name) === lower(m[1]))) throw fail(1060, '42S21', `Duplicate column name '${m[1]}'`)
    const def = columnDefinition(m[2])
    model.columns.push({ name: m[1], type: def.type, notNull: def.notNull, dflt: def.dflt })
    if (def.unique) model.uniques.push([m[1]])
    const fill = def.notNull && def.dflt === null ? [[m[1], isText(def.type) ? "''" : '0']] : []
    return rebuild(db, table, model, fill.length ? fill : [])
  } else if ((m = new RegExp(`^MODIFY\\s+(?:COLUMN\\s+)?${ID}\\s+(.+)$`, 'is').exec(clause))) {
    const c = col(m[1])
    const def = columnDefinition(m[2])
    Object.assign(c, { type: def.type, notNull: def.notNull, dflt: def.dflt })
    if (def.unique) model.uniques.push([c.name])
  } else if ((m = new RegExp(`^CHANGE\\s+(?:COLUMN\\s+)?${ID}\\s+${ID}\\s+(.+)$`, 'is').exec(clause))) {
    const c = col(m[1])
    const def = columnDefinition(m[3])
    const old = c.name
    Object.assign(c, { name: m[2], type: def.type, notNull: def.notNull, dflt: def.dflt })
    model.pk = model.pk.map((n) => (n === old ? m[2] : n))
    model.uniques = model.uniques.map((u) => u.map((n) => (n === old ? m[2] : n)))
    model.fks = model.fks.map((f) => ({ ...f, cols: f.cols.map((n) => (n === old ? m[2] : n)) }))
    // a rename needs the data copied under the new name
    const tmpModel = { ...model }
    db.run(`ALTER TABLE ${q(table)} RENAME COLUMN ${q(old)} TO ${q(m[2])}`)
    return rebuild(db, table, tmpModel)
  } else if (/^DROP\s+PRIMARY\s+KEY$/i.test(clause)) {
    if (!model.pk.length) throw fail(1091, '42000', "Can't DROP 'PRIMARY'; check that column/key exists")
    const referenced = tableNames(db).some((t) => t !== table && readModel(db, t).fks.some((f) => lower(f.table) === lower(table)))
    if (referenced) throw fail(1553, 'HY000', "Cannot drop the primary key: another table's foreign key needs it")
    model.pk = []
  } else if ((m = new RegExp(`^DROP\\s+(?:COLUMN\\s+)?${ID}$`, 'i').exec(clause))) {
    const c = col(m[1])
    if (model.columns.length === 1) throw fail(1090, '42000', 'You can\'t delete all columns with ALTER TABLE; use DROP TABLE instead')
    model.columns = model.columns.filter((x) => x !== c)
    model.pk = model.pk.filter((n) => n !== c.name)
    model.uniques = model.uniques.filter((u) => !u.includes(c.name))
    model.fks = model.fks.filter((f) => !f.cols.includes(c.name))
  } else {
    throw fail(1064, '42000', `You have an error in your SQL syntax near '${clause}'`)
  }
  rebuild(db, table, model)
}

// ---- the statements MySQL has and SQLite has not --------------------------------

function describe(db, name) {
  const table = findTable(db, name)
  if (!table) throw fail(1146, '42S02', `Table '${db.mysql.current}.${name}' doesn't exist`)
  const model = readModel(db, table)
  const rows = model.columns.map((c) => {
    const inPk = model.pk.includes(c.name)
    const single = model.uniques.some((u) => u.length === 1 && u[0] === c.name)
    const key = inPk ? 'PRI' : single ? 'UNI' : model.fks.some((f) => f.cols.includes(c.name)) ? 'MUL' : ''
    const type = lower(c.type).replace(/^integer$/, 'int').replace(/^numeric/, 'decimal').replace(/\s+/g, '')
    const dflt = c.dflt === null ? null : String(c.dflt).replace(/^'(.*)'$/s, '$1').replace(/''/g, "'")
    return [c.name, type, inPk || c.notNull ? 'NO' : 'YES', key, dflt, '']
  })
  return { columns: ['Field', 'Type', 'Null', 'Key', 'Default', 'Extra'], rows }
}

function needDatabase(db) {
  if (!db.mysql.current) throw fail(1046, '3D000', 'No database selected')
}

/**
 * Work out what to do with one statement. Returns
 *   { rows: { columns, rows } }   a result made here (DESCRIBE, SHOW ...),
 *   { done: true }                a statement carried out here (USE, ALTER ...),
 *   { sql, after? }               SQLite should run this (changed where needed); `after()` tidies up when it has run.
 */
export function planStatement(db, text) {
  const s = squash(text)
  const st = db.mysql
  st.last = s
  let m
  if ((m = /^USE\s+`?([A-Za-z0-9_$]+)`?$/i.exec(s))) {
    const name = lower(m[1])
    if (!st.databases.has(name) && !SYSTEM_DATABASES.includes(name)) throw fail(1049, '42000', `Unknown database '${m[1]}'`)
    st.current = name
    return { done: true }
  }
  if ((m = /^CREATE\s+(?:DATABASE|SCHEMA)\s+(IF\s+NOT\s+EXISTS\s+)?`?([A-Za-z0-9_$]+)`?$/i.exec(s))) {
    const name = lower(m[2])
    if (st.databases.has(name) || SYSTEM_DATABASES.includes(name)) {
      if (m[1]) return { done: true }
      throw fail(1007, 'HY000', `Can't create database '${m[2]}'; database exists`)
    }
    st.databases.add(name)
    return { done: true }
  }
  if ((m = /^DROP\s+(?:DATABASE|SCHEMA)\s+(IF\s+EXISTS\s+)?`?([A-Za-z0-9_$]+)`?$/i.exec(s))) {
    const name = lower(m[2])
    if (!st.databases.has(name)) {
      if (m[1]) return { done: true }
      throw fail(1008, 'HY000', `Can't drop database '${m[2]}'; database doesn't exist`)
    }
    if (st.current === name) {
      db.run('PRAGMA foreign_keys = OFF')
      try {
        for (const t of tableNames(db)) db.run(`DROP TABLE ${q(t)}`)
      } finally {
        db.run('PRAGMA foreign_keys = ON')
      }
      st.current = null
    }
    st.databases.delete(name)
    return { done: true }
  }
  if (/^SHOW\s+(?:DATABASES|SCHEMAS)$/i.test(s)) {
    const all = [...new Set([...SYSTEM_DATABASES, ...st.databases])].sort()
    return { rows: { columns: ['Database'], rows: all.map((d) => [d]) } }
  }
  if (/^SHOW\s+TABLES$/i.test(s)) {
    needDatabase(db)
    return { rows: { columns: [`Tables_in_${st.current}`], rows: tableNames(db).map((t) => [lower(t)]) } }
  }
  if ((m = /^(?:DESCRIBE|DESC|SHOW\s+(?:COLUMNS|FIELDS)\s+FROM)\s+`?([A-Za-z0-9_$]+)`?$/i.exec(s))) {
    needDatabase(db)
    return { rows: describe(db, m[1]) }
  }
  if ((m = /^ALTER\s+TABLE\s+`?([A-Za-z0-9_$]+)`?\s+(ADD|MODIFY|CHANGE|DROP)\b(.*)$/is.exec(s))) {
    needDatabase(db)
    alterTable(db, m[1], `${m[2]}${m[3]}`.trim())
    return { done: true }
  }
  if (/^CREATE\s+TABLE\b/i.test(s)) {
    needDatabase(db)
    // MySQL compares text without regard to case; SQLite needs COLLATE NOCASE on the column to do the same.
    const sql = text.replace(CHAR_TYPE, '$& COLLATE NOCASE').replace(/\bTEXT\b(?!\s+COLLATE)/gi, '$& COLLATE NOCASE')
    const name = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([A-Za-z0-9_$]+)`?/i.exec(s)?.[1]
    return { sql: withPrimaryKeysNotNull(mysqlNative(sql)), after: () => makePrimaryKeysNotNull(db, name) }
  }
  if (/^DROP\s+TABLE\b/i.test(s)) needDatabase(db)
  return { sql: mysqlNative(text) }
}

/**
 * MySQL's `/` always divides as decimals (12/100 is 0.12); SQLite divides whole numbers as whole numbers (12/100 is 0).
 * `a/b` becomes `a*1.0/b`, which keeps the order of the calculation. Also MySQL's TRIM('x' FROM text).
 */
function mysqlNative(sql) {
  let out = ''
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i]
    const two = sql.slice(i, i + 2)
    if (two === '--' || c === '#') {
      const end = sql.indexOf('\n', i)
      const stop = end === -1 ? sql.length : end
      out += sql.slice(i, stop)
      i = stop - 1
    } else if (two === '/*') {
      const end = sql.indexOf('*/', i + 2)
      const stop = end === -1 ? sql.length : end + 2
      out += sql.slice(i, stop)
      i = stop - 1
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1
      while (j < sql.length) {
        if (sql[j] === '\\' && c !== '`') j++
        else if (sql[j] === c) {
          if (sql[j + 1] === c) j++
          else break
        }
        j++
      }
      out += sql.slice(i, j + 1)
      i = j
    } else if (c === '/') out += '*1.0/'
    else out += c
  }
  return out.replace(/\bTRIM\s*\(\s*(?:(BOTH|LEADING|TRAILING)\s+)?('(?:[^']|'')*'|"(?:[^"]|"")*")\s+FROM\s+/gi, (_, mode, lit) => `MYSQL_TRIM('${(mode ?? 'BOTH').toUpperCase()}', ${lit}, `)
}

/** A PRIMARY KEY column is NOT NULL in MySQL; SQLite lets NULL in unless it says so. Done for `col TYPE PRIMARY KEY` in the column list. */
function withPrimaryKeysNotNull(sql) {
  return sql.replace(/((?:\(|,)\s*`?[A-Za-z_][A-Za-z0-9_$]*`?\s+[A-Za-z]+(?:\s*\(\s*\d+\s*\))?(?:\s+COLLATE\s+NOCASE)?)(\s+PRIMARY\s+KEY\b)/gi, '$1 NOT NULL$2')
}

/** A table-level PRIMARY KEY (a, b) leaves SQLite's columns open to NULL: rebuild the (new, empty) table so they are NOT NULL. */
function makePrimaryKeysNotNull(db, name) {
  const table = name && findTable(db, name)
  if (!table) return
  const model = readModel(db, table)
  if (model.pk.every((p) => model.columns.find((c) => c.name === p)?.notNull)) return
  rebuild(db, table, model)
}

// ---- MySQL-style error messages ---------------------------------------------------

/** The SQLite message in MySQL's words. Messages that are already MySQL's are returned unchanged. */
export function mysqlMessage(message, db) {
  const current = db?.mysql?.current ?? ''
  let m
  if (/^ERROR \d+ /.test(message)) return message
  if ((m = /no such table: (?:\w+\.)?(.+)/i.exec(message))) return `ERROR 1146 (42S02): Table '${current}.${m[1]}' doesn't exist`
  if ((m = /table (.+) already exists/i.exec(message))) return `ERROR 1050 (42S01): Table '${m[1].replace(/"/g, '')}' already exists`
  if ((m = /no such column: (?:\w+\.)?(.+)/i.exec(message))) return `ERROR 1054 (42S22): Unknown column '${m[1]}' in 'field list'`
  if ((m = /UNIQUE constraint failed: (.+)/i.exec(message))) return `ERROR 1062 (23000): Duplicate entry for key '${m[1]}'`
  if ((m = /NOT NULL constraint failed: (?:\w+\.)?(.+)/i.exec(message))) return `ERROR 1048 (23000): Column '${m[1]}' cannot be null`
  if (/FOREIGN KEY constraint failed/i.test(message) && /^(DELETE|UPDATE)\b/i.test(db?.mysql?.last ?? '')) return 'ERROR 1451 (23000): Cannot delete or update a parent row: a foreign key constraint fails (other rows still point to this one)'
  if (/FOREIGN KEY constraint failed/i.test(message)) return 'ERROR 1452 (23000): Cannot add or update a child row: a foreign key constraint fails'
  if ((m = /no such function: (.+)/i.exec(message))) return `ERROR 1305 (42000): FUNCTION ${m[1]} does not exist`
  if (/(\d+) values for (\d+) columns|has (\d+) columns but (\d+) values/i.test(message)) return "ERROR 1136 (21S01): Column count doesn't match value count"
  if (/syntax error|unrecognized token|incomplete input/i.test(message)) return `ERROR 1064 (42000): You have an error in your SQL syntax (${message})`
  return message
}
