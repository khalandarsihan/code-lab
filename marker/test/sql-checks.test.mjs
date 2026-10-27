// Job 9c: the SQL check types used by the Intermediate and Advanced courses, marked through the real service.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { passes, startMarker } from './helpers.mjs'

let marker
before(async () => {
  marker = await startMarker({ concurrency: 2, queueMax: 4 })
})
after(async () => marker.close())

const sql = (code, tests, extra = {}) => marker.post({ runtime: 'sql', database: 'school', prior: [], code, tests, ...extra })

describe('marker: SQL check types', () => {
  test('state after DDL: schemaHas, and the plan of the last SELECT', async () => {
    const code = "CREATE TABLE clubs (club_id INTEGER PRIMARY KEY, name TEXT NOT NULL, teacher_id INTEGER, FOREIGN KEY (teacher_id) REFERENCES teachers(teacher_id));\nCREATE INDEX idx_club_teacher ON clubs(teacher_id);\nSELECT * FROM clubs WHERE teacher_id = 1;"
    const r = await sql(code, [
      { label: 'table', schemaHas: { tables: ['clubs'], primaryKey: { clubs: ['club_id'] }, notNull: { clubs: ['name'] }, foreignKeys: [{ table: 'clubs', column: 'teacher_id', references: 'teachers.teacher_id' }] } },
      { label: 'index', schemaHas: { indexes: [{ table: 'clubs', columns: ['teacher_id'] }] } },
      { label: 'plan', planIncludes: 'USING INDEX idx_club_teacher' },
      { label: 'wrong', schemaHas: { tables: ['nothing'] } },
    ])
    assert.deepEqual(passes(r), [true, true, true, false], JSON.stringify(r.body))
  })

  test('state after DML: rowsChanged, dataUnchanged, a list of afterQuery, ROLLBACK', async () => {
    const t = [
      { label: 'rows', rowsChanged: 1 },
      { label: 'list', afterQuery: [{ query: "SELECT COUNT(*) FROM teachers", expected: [[99]] }, { query: "SELECT name FROM teachers WHERE teacher_id = 1", expected: [['Anitha Menon']] }] },
      { label: 'students untouched', dataUnchanged: 'students' },
    ]
    const r = await sql("UPDATE teachers SET joined_year = 2000 WHERE teacher_id = 1;", t)
    assert.deepEqual(passes(r), [true, false, true], JSON.stringify(r.body))
    const rb = await sql('BEGIN; DELETE FROM marks; ROLLBACK;', [{ label: 'kept', afterQuery: { query: 'SELECT COUNT(*) > 100 FROM marks', expected: [[1]] } }])
    assert.deepEqual(passes(rb), [true], JSON.stringify(rb.body))
  })

  test('a runaway query stops with a friendly message and the job still answers', async () => {
    const r = await sql('WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c) SELECT n FROM c', [{ label: 'x', rowCount: 1 }])
    assert.equal(r.status, 200)
    assert.deepEqual(passes(r), [false])
    assert.match(r.body.run_error, /stopped/)
    const cross = await sql('SELECT * FROM marks a, marks b, marks c', [{ label: 'x', rowCount: 1 }])
    assert.match(cross.body.run_error, /stopped/)
  })

  test('row order only matters when the reference query has ORDER BY', async () => {
    const ordered = [{ label: 'o', resultEquals: { solutionQuery: 'SELECT name FROM teachers ORDER BY name' } }]
    assert.deepEqual(passes(await sql('SELECT name FROM teachers ORDER BY name DESC', ordered)), [false])
    assert.deepEqual(passes(await sql('SELECT name FROM teachers ORDER BY name', ordered)), [true])
    assert.deepEqual(passes(await sql('SELECT name FROM teachers ORDER BY name DESC', [{ label: 'u', resultEquals: { solutionQuery: 'SELECT name FROM teachers' } }])), [true])
  })

  test('column names and aliases', async () => {
    const t = [{ label: 'alias', columnsEqual: ['teacher'] }]
    assert.deepEqual(passes(await sql('SELECT name AS teacher FROM teachers', t)), [true])
    assert.deepEqual(passes(await sql('SELECT name FROM teachers', t)), [false])
  })
})
