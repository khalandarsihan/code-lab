import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { checkSql, friendlySqlError, sourceHas, stripSql, createDatabase, runStatements } from '../../src/runners/sqlEngine.js'

const initSqlJs = createRequire(import.meta.url)('sql.js/dist/sql-wasm.js')
const SQL = await initSqlJs()
const DB = `CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, score INTEGER);
INSERT INTO t VALUES (1,'Asha',90),(2,'Ravi',75),(3,'Meena',NULL);`

test('sourceHas ignores comments and quoted text, and is case-insensitive', () => {
  assert.equal(sourceHas('select * from t where id = 1', 'WHERE'), true)
  assert.equal(sourceHas("SELECT 'WHERE' FROM t", 'WHERE'), false)
  assert.equal(sourceHas('SELECT * FROM t -- WHERE later', 'WHERE'), false)
  assert.equal(sourceHas('SELECT * FROM t /* LIMIT 1 */', 'LIMIT'), false)
  assert.equal(sourceHas('SELECT a FROM t GROUP   BY a', 'GROUP BY'), true)
  assert.equal(sourceHas('SELECT COUNT(*) FROM t', 'COUNT'), true)
  assert.equal(sourceHas('SELECT discount FROM t', 'COUNT'), false)
  assert.equal(sourceHas('SELECT 1 FROM t', 'SELECT 1'), true)
})

test('stripSql handles doubled quotes inside text', () => {
  assert.doesNotMatch(stripSql("SELECT 'it''s WHERE' FROM t"), /WHERE/)
})

test('friendlySqlError gives plain-English tips for the common mistakes', () => {
  assert.match(friendlySqlError(new Error('no such column: nme')).tip, /no column called nme/)
  assert.match(friendlySqlError(new Error('no such table: studnts')).tip, /no table called studnts/)
  assert.match(friendlySqlError(new Error('near "FROM": syntax error')).tip, /comma/)
  assert.match(friendlySqlError(new Error('unrecognized token: "\'abc"')).tip, /quote/)
  assert.equal(friendlySqlError(new Error('something odd')).tip, null)
})

test('runStatements runs several statements and keeps the last SELECT', () => {
  const db = createDatabase(SQL, DB)
  const r = runStatements(db, "SELECT * FROM t; INSERT INTO t VALUES (4,'Zed',1); SELECT COUNT(*) FROM t;")
  assert.equal(r.error, null)
  assert.equal(r.log.length, 3)
  assert.equal(r.log[1].changes, 1)
  assert.deepEqual(r.last.rows, [[4]])
})

test('checkSql: resultEquals ignores row order unless the reference query has ORDER BY', () => {
  const tests = [{ label: 'r', resultEquals: { solutionQuery: 'SELECT name FROM t' } }]
  assert.equal(checkSql(SQL, { dbSql: DB, code: 'SELECT name FROM t ORDER BY name DESC', tests }).results[0].pass, true)
  const ordered = [{ label: 'r', resultEquals: { solutionQuery: 'SELECT name FROM t ORDER BY name' } }]
  assert.equal(checkSql(SQL, { dbSql: DB, code: 'SELECT name FROM t ORDER BY name DESC', tests: ordered }).results[0].pass, false)
  assert.equal(checkSql(SQL, { dbSql: DB, code: 'SELECT name FROM t ORDER BY name', tests: ordered }).results[0].pass, true)
})

test('checkSql: columnsEqual, rowCount, sourceIncludes and sourceExcludes', () => {
  const tests = [
    { label: 'cols', columnsEqual: ['NAME'] },
    { label: 'count', rowCount: { min: 2, max: 3 } },
    { label: 'has', sourceIncludes: ['select', 'from'] },
    { label: 'no limit', sourceExcludes: 'LIMIT' },
  ]
  assert.deepEqual(checkSql(SQL, { dbSql: DB, code: 'SELECT name FROM t', tests }).results.map((r) => r.pass), [true, true, true, true])
  assert.deepEqual(checkSql(SQL, { dbSql: DB, code: 'SELECT name FROM t LIMIT 1', tests }).results.map((r) => r.pass), [true, false, true, false])
})

test('checkSql: afterQuery checks the data after INSERT/UPDATE/DELETE, replaying earlier tasks first', () => {
  const tests = [{ label: 'after', afterQuery: { query: 'SELECT score FROM t WHERE id = 4', expected: [[50]] } }]
  const prior = ["INSERT INTO t VALUES (4, 'Zed', 1);"]
  assert.equal(checkSql(SQL, { dbSql: DB, prior, code: 'UPDATE t SET score = 50 WHERE id = 4;', tests }).results[0].pass, true)
  assert.equal(checkSql(SQL, { dbSql: DB, prior, code: 'UPDATE t SET score = 51 WHERE id = 4;', tests }).results[0].pass, false)
  // The student's own earlier Run does not matter: every check starts from a fresh database.
  assert.equal(checkSql(SQL, { dbSql: DB, code: 'UPDATE t SET score = 50 WHERE id = 4;', tests }).results[0].pass, false)
})

test('checkSql: an error in the student code fails every test and reports the problem', () => {
  const r = checkSql(SQL, { dbSql: DB, code: 'SELEC name FROM t', tests: [{ label: 'x', rowCount: 3 }] })
  assert.equal(r.results[0].pass, false)
  assert.match(r.runError, /syntax error/)
})

test('checkSql never returns reference queries or expected data', () => {
  const r = checkSql(SQL, { dbSql: DB, code: 'SELECT id FROM t', tests: [{ label: 'x', hint: 'try again', resultEquals: { solutionQuery: 'SELECT name FROM t' } }] })
  assert.doesNotMatch(JSON.stringify(r), /solutionQuery|Asha|Ravi/)
})
