// Job 9c: the SQL check types added for the Intermediate and Advanced courses.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { checkSql, runStatements, createDatabase, checkStructure, resultIsStable, queryPlan } from '../../src/runners/sqlEngine.js'

const SQL = await (createRequire(import.meta.url)('sql.js/dist/sql-wasm.js'))()
const DB = `CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, score INTEGER);
INSERT INTO t VALUES (1,'Asha',90),(2,'Ravi',75),(3,'Meena',NULL),(4,'Dev',75);`
const run = (code, tests, extra = {}) => checkSql(SQL, { dbSql: DB, code, tests, ...extra }).results.map((r) => r.pass)

test('row limit: an accidental cross join or an endless recursive CTE is stopped with a friendly message', () => {
  const db = createDatabase(SQL, DB)
  const endless = runStatements(db, 'WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c) SELECT n FROM c', { maxRows: 1000 })
  assert.equal(endless.error.limit, 'rows')
  assert.match(endless.error.message, /stopped/)
  assert.match(endless.error.tip, /recursive/)
  assert.equal(endless.last, null)
  // the database is still usable afterwards
  assert.deepEqual(runStatements(db, 'SELECT COUNT(*) FROM t').last.rows, [[4]])
  const cross = runStatements(db, 'SELECT * FROM t a, t b, t c, t d, t e, t f', { maxRows: 1000 })
  assert.equal(cross.error.limit, 'rows')
  assert.equal(runStatements(db, 'SELECT * FROM t a, t b').error, null)
})

test('row limit: a recursive CTE with a stop rule is fine, and the default limit allows normal results', () => {
  const db = createDatabase(SQL, DB)
  const ok = runStatements(db, 'WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 100) SELECT n FROM c')
  assert.equal(ok.error, null)
  assert.equal(ok.last.total, 100)
})

test('time limit: stops a query that keeps producing rows too slowly', () => {
  const db = createDatabase(SQL, DB)
  const r = runStatements(db, 'WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c) SELECT n FROM c', { maxRows: 1e9, maxMillis: 30 })
  assert.equal(r.error.limit, 'time')
})

test('checkSql reports a limit as the run error and fails every test', () => {
  const res = checkSql(SQL, { dbSql: DB, code: 'SELECT * FROM t a, t b, t c, t d, t e, t f', tests: [{ label: 'x', rowCount: 1 }], limits: { maxRows: 100, maxMillis: 3000 } })
  assert.equal(res.results[0].pass, false)
  assert.match(res.runError, /stopped/)
})

test('afterQuery accepts a list: every query must match', () => {
  const t = [{ label: 'two', afterQuery: [{ query: 'SELECT COUNT(*) FROM t', expected: [[5]] }, { query: "SELECT score FROM t WHERE name = 'Zed'", expected: [[60]] }] }]
  assert.deepEqual(run("INSERT INTO t VALUES (5,'Zed',60);", t), [true])
  assert.deepEqual(run("INSERT INTO t VALUES (5,'Zed',61);", t), [false])
})

test('schemaHas: tables, columns, keys, indexes, views and triggers are checked on the student database', () => {
  const code = `CREATE TABLE pupil (id INTEGER PRIMARY KEY, name TEXT NOT NULL, mail TEXT UNIQUE, age INTEGER CHECK (age > 0));
CREATE TABLE pet (id INTEGER PRIMARY KEY, pupil_id INTEGER, FOREIGN KEY (pupil_id) REFERENCES pupil(id));
CREATE INDEX idx_pet_pupil ON pet(pupil_id);
CREATE VIEW v AS SELECT name FROM pupil;
CREATE TRIGGER trg AFTER INSERT ON pupil BEGIN SELECT 1; END;`
  const spec = {
    tables: ['Pupil', 'pet'], views: ['v'], triggers: ['trg'],
    columns: { pupil: ['id', 'name'] }, primaryKey: { pupil: ['id'] }, notNull: { pupil: ['name'] }, unique: { pupil: [['mail']] },
    foreignKeys: [{ table: 'pet', column: 'pupil_id', references: 'pupil.id' }], indexes: [{ table: 'pet', columns: ['pupil_id'] }],
    checkOn: ['pupil'], lacksColumns: { pet: ['pupil_name'] }, defaults: { pupil: [] }, types: { pupil: { age: 'integer' } }, minTables: 3, maxTables: 3, everyTableHasPrimaryKey: true, minForeignKeys: 1,
  }
  const full = checkSql(SQL, { dbSql: DB, code, tests: [{ label: 'ok', schemaHas: spec }] }); assert.equal(full.results[0].pass, true, full.results[0].detail ?? full.runError)
  for (const [key, bad] of Object.entries({
    tables: { tables: ['nope'] }, views: { views: ['w'] }, triggers: { triggers: ['u'] }, columns: { columns: { pupil: ['zzz'] } },
    primaryKey: { primaryKey: { pupil: ['name'] } }, notNull: { notNull: { pupil: ['mail'] } }, unique: { unique: { pupil: [['name']] } },
    foreignKeys: { foreignKeys: [{ table: 'pet', column: 'id', references: 'pupil.id' }] }, indexes: { indexes: [{ table: 'pet', columns: ['id'] }] },
    lacksColumns: { lacksColumns: { pet: ['id'] } }, defaults: { defaults: { pupil: ['name'] } },
    checkOn: { checkOn: ['pet'] }, types: { types: { pupil: { age: 'text' } } }, minTables: { minTables: 4 }, maxTables: { maxTables: 2 },
    minFk: { minForeignKeys: 2 },
  })) assert.deepEqual(run(code, [{ label: key, schemaHas: bad }]), [false], key)
  assert.deepEqual(run('CREATE TABLE a (x INTEGER);', [{ label: 'pk', schemaHas: { everyTableHasPrimaryKey: true } }]), [false])
})

test('schemaHas: a composite primary key and the failure message', () => {
  const db = createDatabase(SQL, 'CREATE TABLE e (s INTEGER, c INTEGER, PRIMARY KEY (s, c));')
  assert.equal(checkStructure(db, { primaryKey: { e: ['c', 's'] } }), null)
  assert.match(checkStructure(db, { tables: ['x'] }), /no table called x/)
})

test('planIncludes and planExcludes look at EXPLAIN QUERY PLAN of the last SELECT', () => {
  const withIndex = 'CREATE INDEX idx_name ON t(name); SELECT * FROM t WHERE name = \'Asha\';'
  const without = "SELECT * FROM t WHERE name = 'Asha';"
  const t = [{ label: 'uses', planIncludes: 'USING INDEX idx_name' }, { label: 'no scan', planExcludes: 'SCAN' }]
  assert.deepEqual(run(withIndex, t), [true, true])
  assert.deepEqual(run(without, t), [false, false])
  assert.deepEqual(run('CREATE INDEX z ON t(name);', t), [false, false]) // no SELECT at all
  assert.match(queryPlan(createDatabase(SQL, DB), 'SELECT * FROM t WHERE id = 1')[0], /SEARCH/)
  assert.match(queryPlan(createDatabase(SQL, DB), 'EXPLAIN QUERY PLAN SELECT * FROM t WHERE id = 1')[0], /SEARCH/)
  assert.deepEqual(run("CREATE INDEX idx_name ON t(name); EXPLAIN QUERY PLAN SELECT * FROM t WHERE name = 'Asha';", [{ label: 'uses', planIncludes: 'idx_name' }]), [true])
})

test('rowsChanged and dataUnchanged', () => {
  assert.deepEqual(run('UPDATE t SET score = 0 WHERE score = 75;', [{ label: 'two', rowsChanged: 2 }]), [true])
  assert.deepEqual(run('UPDATE t SET score = 0;', [{ label: 'two', rowsChanged: 2 }]), [false])
  assert.deepEqual(run('UPDATE t SET score = 0;', [{ label: 'range', rowsChanged: { min: 1, max: 4 } }]), [true])
  assert.deepEqual(run('SELECT * FROM t;', [{ label: 'same', dataUnchanged: 't' }]), [true])
  assert.deepEqual(run('DELETE FROM t WHERE id = 1;', [{ label: 'same', dataUnchanged: ['t'] }]), [false])
})

test('transactions: ROLLBACK leaves the data alone, COMMIT keeps it', () => {
  const t = [{ label: 'count', afterQuery: { query: 'SELECT COUNT(*) FROM t', expected: [[4]] } }]
  assert.deepEqual(run("BEGIN; DELETE FROM t; ROLLBACK;", t), [true])
  assert.deepEqual(run("BEGIN; DELETE FROM t; COMMIT;", t), [false])
})

test('ordering rules: resultEquals is order-free unless the reference has ORDER BY or ignoreRowOrder says so', () => {
  assert.deepEqual(run('SELECT name FROM t ORDER BY name DESC', [{ label: 'a', resultEquals: { solutionQuery: 'SELECT name FROM t ORDER BY name' } }]), [false])
  assert.deepEqual(run('SELECT name FROM t ORDER BY name DESC', [{ label: 'a', resultEquals: { solutionQuery: 'SELECT name FROM t ORDER BY name', ignoreRowOrder: true } }]), [true])
  assert.deepEqual(run('SELECT name FROM t ORDER BY name DESC', [{ label: 'a', resultEquals: { solutionQuery: 'SELECT name FROM t' } }]), [true])
})

test('resultIsStable catches ties and LIMIT without a full ORDER BY', () => {
  assert.equal(resultIsStable(SQL, DB, [], 'SELECT name FROM t ORDER BY id'), true)
  assert.equal(resultIsStable(SQL, DB, [], 'SELECT name FROM t ORDER BY score'), false) // 75 is tied, and NULL...
  assert.equal(resultIsStable(SQL, DB, [], 'SELECT name FROM t ORDER BY score, id'), true)
  assert.equal(resultIsStable(SQL, DB, [], 'SELECT name FROM t LIMIT 2'), false)
  assert.equal(resultIsStable(SQL, DB, [], 'SELECT name FROM t'), true)
})
