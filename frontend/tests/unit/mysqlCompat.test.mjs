// The MySQL layer the Second PUC lessons run on (statements SQLite lacks, ALTER TABLE, MySQL functions and messages).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createDatabase, runStatements } from '../../src/runners/sqlEngine.js'
import { splitStatements } from '../../src/runners/mysqlCompat.js'

const SQL = await (createRequire(import.meta.url)('sql.js/dist/sql-wasm.js'))()
const blank = () => createDatabase(SQL, '-- mysql:\n')
const school = () => createDatabase(SQL, '-- mysql: school\nCREATE TABLE t (id INT PRIMARY KEY, name VARCHAR(10));\nINSERT INTO t VALUES (1, \'Asha\');')
const run = (db, code) => runStatements(db, code)
const rows = (db, code) => {
  const r = run(db, code)
  assert.equal(r.error, null, r.error?.message)
  return r.last.rows
}

test('only a file that starts with "-- mysql:" is changed; plain SQLite lessons are untouched', () => {
  const plain = createDatabase(SQL, 'CREATE TABLE t (a INT);')
  assert.equal(plain.mysql, undefined)
  assert.match(run(plain, 'SHOW TABLES;').error.message, /syntax error/)
  assert.ok(school().mysql)
})

test('splitStatements keeps semicolons inside quotes and comments', () => {
  assert.deepEqual(splitStatements("SELECT 'a;b'; -- x; y\nSELECT 2; /* ; */ SELECT 3"), ['SELECT \'a;b\'', '-- x; y\nSELECT 2', '/* ; */ SELECT 3'])
  assert.deepEqual(splitStatements('  ;; -- only a comment\n'), [])
})

test('no database is chosen in a blank lab: CREATE DATABASE and USE come first', () => {
  const db = blank()
  assert.match(run(db, 'CREATE TABLE a (x INT);').error.message, /ERROR 1046.*No database selected/)
  assert.match(run(db, 'SHOW TABLES;').error.message, /No database selected/)
  assert.match(run(db, 'USE nothere;').error.message, /ERROR 1049.*Unknown database 'nothere'/)
  assert.ok(run(db, 'CREATE DATABASE StudentAttendance;').error === null)
  assert.match(run(db, 'CREATE DATABASE studentattendance;').error.message, /ERROR 1007/)
  assert.deepEqual(rows(db, 'SHOW DATABASES;').map((r) => r[0]), ['information_schema', 'mysql', 'performance_schema', 'studentattendance', 'sys'])
  assert.deepEqual(rows(db, 'USE StudentAttendance; SELECT DATABASE();'), [['studentattendance']])
  const shown = run(db, 'SHOW TABLES;')
  assert.deepEqual(shown.last.columns, ['Tables_in_studentattendance'])
  assert.deepEqual(shown.last.rows, [])
})

test('a seeded lab starts with its database already chosen', () => {
  const db = school()
  assert.deepEqual(rows(db, 'SELECT DATABASE();'), [['school']])
  assert.deepEqual(rows(db, 'SHOW TABLES;'), [['t']])
  assert.deepEqual(rows(db, 'SHOW DATABASES;').map((r) => r[0]).includes('school'), true)
})

test('DROP DATABASE removes the tables of the chosen database', () => {
  const db = school()
  assert.equal(run(db, 'DROP DATABASE school;').error, null)
  assert.match(run(db, 'SHOW TABLES;').error.message, /No database selected/)
  assert.match(run(db, 'DROP DATABASE school;').error.message, /ERROR 1008/)
  assert.equal(run(db, 'DROP DATABASE IF EXISTS school;').error, null)
})

test('DESCRIBE shows Field, Type, Null, Key, Default, Extra like MySQL', () => {
  const db = school()
  run(db, 'CREATE TABLE STUDENT(RollNumber INT, SName VARCHAR(20) NOT NULL, SDateofBirth DATE, GUID CHAR (12), PRIMARY KEY (RollNumber));')
  const r = run(db, 'DESCRIBE STUDENT;')
  assert.deepEqual(r.last.columns, ['Field', 'Type', 'Null', 'Key', 'Default', 'Extra'])
  assert.deepEqual(r.last.rows, [
    ['RollNumber', 'int', 'NO', 'PRI', null, ''],
    ['SName', 'varchar(20)', 'NO', '', null, ''],
    ['SDateofBirth', 'date', 'YES', '', null, ''],
    ['GUID', 'char(12)', 'YES', '', null, ''],
  ])
  assert.deepEqual(rows(db, 'desc student'), r.last.rows) // DESC, any case, no semicolon
  assert.match(run(db, 'DESCRIBE nothing;').error.message, /ERROR 1146.*doesn't exist/)
})

test('a primary key can never hold NULL, however it is written', () => {
  const db = school()
  run(db, 'CREATE TABLE a (x INT PRIMARY KEY, y INT); CREATE TABLE b (x INT, y INT, PRIMARY KEY (x, y));')
  assert.match(run(db, 'INSERT INTO a (y) VALUES (1);').error.message, /ERROR 1048.*cannot be null/)
  assert.match(run(db, 'INSERT INTO b (x, y) VALUES (1, NULL);').error.message, /ERROR 1048/)
})

test('text is compared without regard to case, as in MySQL', () => {
  const db = school()
  assert.deepEqual(rows(db, "SELECT id FROM t WHERE name = 'ASHA';"), [[1]])
  run(db, 'CREATE TABLE u (n VARCHAR(5)); INSERT INTO u VALUES (\'Ab\');')
  assert.deepEqual(rows(db, "SELECT n FROM u WHERE n = 'aB';"), [['Ab']])
})

test('ALTER TABLE: the textbook sequence of Section 9.4.4', () => {
  const db = blank()
  run(db, 'CREATE DATABASE sa; USE sa;')
  run(db, `CREATE TABLE STUDENT(RollNumber INT, SName VARCHAR(20), SDateofBirth DATE, GUID CHAR (12), PRIMARY KEY (RollNumber));
    CREATE TABLE GUARDIAN(GUID CHAR(12), GName VARCHAR(20), GPhone CHAR(10), GAddress VARCHAR(30));
    CREATE TABLE ATTENDANCE(AttendanceDate DATE, RollNumber INT, AttendanceStatus CHAR(1) NOT NULL);`)
  for (const sql of [
    'ALTER TABLE GUARDIAN ADD PRIMARY KEY (GUID);',
    'ALTER TABLE ATTENDANCE ADD PRIMARY KEY(AttendanceDate, RollNumber);',
    'ALTER TABLE STUDENT ADD FOREIGN KEY(GUID) REFERENCES GUARDIAN(GUID);',
    'ALTER TABLE ATTENDANCE ADD FOREIGN KEY(RollNumber) REFERENCES STUDENT(RollNumber);',
    'ALTER TABLE GUARDIAN ADD UNIQUE(GPhone);',
    'ALTER TABLE GUARDIAN ADD income INT;',
    'ALTER TABLE GUARDIAN MODIFY GAddress VARCHAR(40);',
    'ALTER TABLE STUDENT MODIFY SName VARCHAR(20) NOT NULL;',
    "ALTER TABLE STUDENT MODIFY SDateofBirth DATE DEFAULT '2000-05-15';",
  ]) assert.equal(run(db, sql).error, null, sql)
  assert.deepEqual(rows(db, 'DESCRIBE GUARDIAN;'), [
    ['GUID', 'char(12)', 'NO', 'PRI', null, ''],
    ['GName', 'varchar(20)', 'YES', '', null, ''],
    ['GPhone', 'char(10)', 'YES', 'UNI', null, ''],
    ['GAddress', 'varchar(40)', 'YES', '', null, ''],
    ['income', 'int', 'YES', '', null, ''],
  ])
  assert.deepEqual(rows(db, 'DESCRIBE STUDENT;'), [
    ['RollNumber', 'int', 'NO', 'PRI', null, ''],
    ['SName', 'varchar(20)', 'NO', '', null, ''],
    ['SDateofBirth', 'date', 'YES', '', '2000-05-15', ''],
    ['GUID', 'char(12)', 'YES', 'MUL', null, ''],
  ])
  assert.deepEqual(rows(db, 'DESCRIBE ATTENDANCE;').map((r) => [r[0], r[3]]), [['AttendanceDate', 'PRI'], ['RollNumber', 'PRI'], ['AttendanceStatus', '']])
  // the keys really work
  assert.match(run(db, "INSERT INTO STUDENT VALUES (1, 'Asha', '2003-05-15', '999999999999');").error.message, /ERROR 1452/)
  assert.equal(run(db, "INSERT INTO GUARDIAN (GUID, GName) VALUES ('111111111111', 'Baichung'); INSERT INTO STUDENT VALUES (1, 'Asha', '2003-05-15', '111111111111');").error, null)
  assert.match(run(db, "INSERT INTO STUDENT VALUES (1, 'Dup', '2003-05-15', NULL);").error.message, /ERROR 1062/)
  assert.equal(run(db, "INSERT INTO STUDENT (RollNumber, SName) VALUES (2, 'Ravi');").error, null)
  assert.deepEqual(rows(db, 'SELECT SDateofBirth FROM STUDENT WHERE RollNumber = 2;'), [['2000-05-15']]) // the DEFAULT
  // drop a column and the primary key
  assert.equal(run(db, 'ALTER TABLE GUARDIAN DROP income;').error, null)
  assert.deepEqual(rows(db, 'DESCRIBE GUARDIAN;').map((r) => r[0]), ['GUID', 'GName', 'GPhone', 'GAddress'])
  assert.match(run(db, 'ALTER TABLE GUARDIAN DROP PRIMARY KEY;').error.message, /ERROR 1553/) // STUDENT still points at it
  assert.equal(run(db, 'ALTER TABLE ATTENDANCE DROP PRIMARY KEY;').error, null)
  assert.equal(rows(db, 'DESCRIBE ATTENDANCE;').filter((r) => r[3] === 'PRI').length, 0)
  assert.deepEqual(rows(db, 'SHOW TABLES;'), [['attendance'], ['guardian'], ['student']])
})

test('ALTER TABLE keeps the rows and refuses changes the data cannot take', () => {
  const db = school()
  run(db, "INSERT INTO t VALUES (2, 'Asha'), (3, NULL);")
  assert.equal(run(db, 'ALTER TABLE t ADD score INT NOT NULL;').error, null)
  assert.deepEqual(rows(db, 'SELECT id, name, score FROM t ORDER BY id;'), [[1, 'Asha', 0], [2, 'Asha', 0], [3, null, 0]])
  assert.match(run(db, 'ALTER TABLE t ADD UNIQUE (name);').error.message, /ERROR 1062/)
  assert.match(run(db, 'ALTER TABLE t MODIFY name VARCHAR(10) NOT NULL;').error.message, /ERROR 1138/)
  assert.deepEqual(rows(db, 'SELECT COUNT(*) FROM t;'), [[3]]) // nothing was lost by the refused changes
  assert.deepEqual(rows(db, 'SHOW TABLES;'), [['t']])
  assert.match(run(db, 'ALTER TABLE t ADD PRIMARY KEY (id);').error.message, /ERROR 1068/)
  assert.match(run(db, 'ALTER TABLE t ADD FOREIGN KEY (id) REFERENCES nope(id);').error.message, /ERROR 1215/)
  assert.match(run(db, 'ALTER TABLE t DROP missing;').error.message, /ERROR 1054/)
  assert.match(run(db, 'ALTER TABLE nope ADD x INT;').error.message, /ERROR 1146/)
})

test('the MySQL string, number and date functions of the textbook', () => {
  const db = school()
  const one = (sql) => rows(db, sql)[0][0]
  assert.equal(one("SELECT UCASE('Asha')"), 'ASHA')
  assert.equal(one("SELECT LCASE('Asha')"), 'asha')
  assert.equal(one("SELECT MID('Informatics', 3, 4)"), 'form')
  assert.equal(one("SELECT SUBSTR('Informatics', 3, 4)"), 'form')
  assert.equal(one("SELECT SUBSTRING('Informatics', 3)"), 'formatics')
  assert.equal(one("SELECT MID('Informatics', -3, 2)"), 'ic')
  assert.equal(one("SELECT LEFT('Informatics', 3)"), 'Inf')
  assert.equal(one("SELECT RIGHT('Informatics', 3)"), 'ics')
  assert.equal(one("SELECT LENGTH('Informatics')"), 11)
  assert.equal(one("SELECT INSTR('Informatics', 'mat')"), 6)
  assert.equal(one("SELECT LTRIM('   hi')"), 'hi')
  assert.equal(one("SELECT TRIM('  hi  ')"), 'hi')
  assert.equal(one('SELECT POWER(2, 5)'), 32)
  assert.equal(one('SELECT POW(3, 2)'), 9)
  assert.equal(one('SELECT MOD(11, 4)'), 3)
  assert.equal(one('SELECT MOD(11, 0)'), null)
  assert.equal(one('SELECT ROUND(1234.5678, 2)'), 1234.57)
  assert.equal(one('SELECT ROUND(1234.5678)'), 1235)
  assert.equal(one('SELECT ROUND(1234.5678, -2)'), 1200)
  assert.equal(one('SELECT ROUND(2.5)'), 3)
  assert.equal(one('SELECT ROUND(-2.5)'), -3)
  assert.equal(one("SELECT YEAR('2003-05-15')"), 2003)
  assert.equal(one("SELECT MONTH('2003-05-15')"), 5)
  assert.equal(one("SELECT DAY('2003-05-15')"), 15)
  assert.equal(one("SELECT MONTHNAME('2003-05-15')"), 'May')
  assert.equal(one("SELECT DAYNAME('2003-05-15')"), 'Thursday')
  assert.equal(one("SELECT DATEDIFF('2003-05-15', '2003-05-01')"), 14)
  assert.equal(one("SELECT YEAR('not a date')"), null)
  assert.match(String(one('SELECT NOW()')), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/)
  assert.match(String(one('SELECT CURDATE()')), /^\d{4}-\d\d-\d\d$/)
  assert.equal(one('SELECT YEAR(NOW()) >= 2026'), 1)
})

test('errors are worded like MySQL, with the plain-English tip kept', () => {
  const db = school()
  const e = (code) => run(db, code).error
  assert.match(e('SELECT * FROM nothere;').message, /^ERROR 1146 \(42S02\): Table 'school\.nothere' doesn't exist/)
  assert.match(e('SELECT nme FROM t;').message, /^ERROR 1054 \(42S22\): Unknown column 'nme'/)
  assert.match(e('SELEC * FROM t;').message, /^ERROR 1064 \(42000\)/)
  assert.match(e('CREATE TABLE t (a INT);').message, /^ERROR 1050 \(42S01\)/)
  assert.match(e('SELECT FOO(1);').message, /^ERROR 1305/)
  assert.match(e('INSERT INTO t VALUES (1, \'x\');').message, /^ERROR 1062/)
  assert.match(run(blank(), 'SHOW TABLES;').error.tip, /USE databasename/)
})

test('MySQL divides as decimals, TRIM(x FROM y) removes the whole text, ADD(col type) works, dates may use slashes', () => {
  const db = school()
  const one = (sql) => rows(db, sql)[0][0]
  assert.equal(one('SELECT 12/100*5000'), 600)
  assert.equal(one('SELECT 7/2'), 3.5)
  assert.equal(one("SELECT 'a/b'"), 'a/b')
  assert.equal(one('SELECT 8 /* a/b */ / 2'), 4)
  assert.equal(one("SELECT TRIM('.com' FROM 'gur@yahoo.com')"), 'gur@yahoo')
  assert.equal(one("SELECT TRIM(LEADING 'x' FROM 'xxabcx')"), 'abcx')
  assert.equal(one("SELECT TRIM(TRAILING 'x' FROM 'xxabcx')"), 'xxabc')
  assert.equal(one('SELECT YEAR("1979/11/26")'), 1979)
  assert.equal(one('SELECT ROUND(342.9234,-1)'), 340)
  assert.equal(run(db, 'ALTER TABLE t ADD(FinalPrice Numeric(10,1));').error, null)
  assert.deepEqual(rows(db, 'DESCRIBE t;').pop(), ['FinalPrice', 'decimal(10,1)', 'YES', '', null, ''])
})

test('a foreign key that blocks a DELETE is worded as MySQL error 1451, one that blocks an INSERT as 1452', () => {
  const db = createDatabase(SQL, '-- mysql: s\nCREATE TABLE p (id INT PRIMARY KEY); CREATE TABLE c (id INT PRIMARY KEY, pid INT, FOREIGN KEY (pid) REFERENCES p(id)); INSERT INTO p VALUES (1); INSERT INTO c VALUES (1, 1);')
  assert.match(run(db, 'DELETE FROM p WHERE id = 1;').error.message, /ERROR 1451/)
  assert.match(run(db, 'INSERT INTO c VALUES (2, 9);').error.message, /ERROR 1452/)
})
