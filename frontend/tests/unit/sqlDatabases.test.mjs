// Job 9c: the new lesson databases load, keep their foreign keys, and carry the NULLs and duplicates the lessons rely on.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createDatabase, runStatements, describeSchema } from '../../src/runners/sqlEngine.js'

const SQL = await (createRequire(import.meta.url)('sql.js/dist/sql-wasm.js'))()
const load = (id) => createDatabase(SQL, readFileSync(fileURLToPath(new URL(`../../src/databases/${id}.sql`, import.meta.url)), 'utf8'))
const one = (db, sql) => runStatements(db, sql).last.rows[0][0]

test('campus: tables, sizes, no broken foreign keys', () => {
  const db = load('campus')
  assert.deepEqual(describeSchema(db).map((t) => t.name), ['attendance', 'courses', 'enrolments', 'forms', 'pupils', 'results', 'teachers'])
  assert.equal(one(db, 'SELECT COUNT(*) FROM pupils'), 40)
  assert.deepEqual(runStatements(db, 'PRAGMA foreign_key_check').last.rows, [])
  assert.ok(one(db, 'SELECT COUNT(*) FROM results') > 300)
})

test('campus: NULLs, namesakes and duplicate enrolments are there on purpose', () => {
  const db = load('campus')
  assert.equal(one(db, 'SELECT COUNT(*) FROM forms WHERE tutor_id IS NULL'), 1)
  assert.equal(one(db, 'SELECT COUNT(*) FROM courses WHERE teacher_id IS NULL'), 1)
  assert.equal(one(db, 'SELECT COUNT(*) FROM pupils WHERE form_id IS NULL'), 2)
  assert.ok(one(db, 'SELECT COUNT(*) FROM pupils WHERE email IS NULL') >= 3)
  assert.ok(one(db, 'SELECT COUNT(*) FROM results WHERE mark IS NULL') >= 10)
  assert.equal(one(db, 'SELECT COUNT(*) FROM (SELECT first_name, last_name FROM pupils GROUP BY 1, 2 HAVING COUNT(*) > 1)'), 1)
  assert.equal(one(db, 'SELECT COUNT(*) FROM (SELECT pupil_id, course_id, term FROM enrolments GROUP BY 1, 2, 3 HAVING COUNT(*) > 1)'), 2)
})

test('shop: tree of categories, guest orders, a duplicate customer, a duplicate order line, a year of dates', () => {
  const db = load('shop')
  assert.deepEqual(runStatements(db, 'PRAGMA foreign_key_check').last.rows, [])
  assert.equal(one(db, 'SELECT COUNT(*) FROM categories WHERE parent_id IS NULL'), 3)
  assert.equal(one(db, 'SELECT COUNT(*) FROM orders WHERE customer_id IS NULL'), 2)
  assert.equal(one(db, 'SELECT COUNT(*) FROM (SELECT name FROM customers GROUP BY name HAVING COUNT(*) > 1)'), 1)
  assert.equal(one(db, 'SELECT COUNT(*) FROM (SELECT order_id, product_id FROM order_items GROUP BY 1, 2 HAVING COUNT(*) > 1)'), 1)
  assert.ok(one(db, 'SELECT COUNT(DISTINCT strftime(\'%m\', order_date)) FROM orders') >= 10)
  assert.ok(one(db, 'SELECT COUNT(*) FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)') >= 3)
  assert.ok(one(db, 'SELECT COUNT(*) FROM customers WHERE email IS NULL') >= 3)
})

test('family: a tree four generations deep with a second small tree', () => {
  const db = load('family')
  assert.deepEqual(runStatements(db, 'PRAGMA foreign_key_check').last.rows, [])
  assert.equal(one(db, 'SELECT COUNT(*) FROM people'), 25)
  const depth = one(db, 'WITH RECURSIVE t(id, d) AS (SELECT person_id, 1 FROM people WHERE person_id = 1 UNION ALL SELECT p.person_id, d + 1 FROM people p JOIN t ON p.parent_id = t.id) SELECT MAX(d) FROM t')
  assert.equal(depth, 5)
  assert.ok(one(db, 'SELECT COUNT(*) FROM people WHERE died IS NULL') > 15)
})

test('blank: a database with no tables', () => {
  assert.deepEqual(describeSchema(load('blank')), [])
})
