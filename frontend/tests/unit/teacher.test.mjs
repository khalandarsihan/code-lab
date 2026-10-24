import test from 'node:test'
import assert from 'node:assert/strict'
import { codeBlocks, filterStudents, sortStudents } from '../../src/courses/teacher.js'

const s = (fullName, completionPercent, lastActive, user = `${fullName.split(' ')[0].toLowerCase()}@school.test`) => ({ fullName, completionPercent, lastActive, user })
const students = [
  s('Ravi Kumar', 40, '2026-10-20 10:00:00.000000'),
  s('asha Verma', 80, '2026-10-24 09:00:00.000000'),
  s('Meena Iyer', 80, null),
  s('Kabir Shah', 10, '2026-10-22 18:30:00.000000'),
]

test('search matches every word in the name or email, ignoring case', () => {
  assert.deepEqual(filterStudents(students, 'ASHA').map((x) => x.fullName), ['asha Verma'])
  assert.deepEqual(filterStudents(students, 'kumar ravi').map((x) => x.fullName), ['Ravi Kumar'])
  assert.deepEqual(filterStudents(students, 'meena@school').map((x) => x.fullName), ['Meena Iyer'])
  assert.equal(filterStudents(students, '   ').length, 4)
  assert.equal(filterStudents(students, 'nobody').length, 0)
})

test('sort by name ignores case', () => {
  assert.deepEqual(sortStudents(students, 'name').map((x) => x.fullName), ['asha Verma', 'Kabir Shah', 'Meena Iyer', 'Ravi Kumar'])
})

test('sort by completion puts the highest first and breaks ties by name', () => {
  assert.deepEqual(sortStudents(students, 'completion').map((x) => x.fullName), ['asha Verma', 'Meena Iyer', 'Ravi Kumar', 'Kabir Shah'])
})

test('sort by last active puts the latest first and students who never worked last', () => {
  assert.deepEqual(sortStudents(students, 'active').map((x) => x.fullName), ['asha Verma', 'Kabir Shah', 'Ravi Kumar', 'Meena Iyer'])
})

test('sorting does not change the original list', () => {
  const copy = students.map((x) => x.fullName)
  sortStudents(students, 'completion')
  assert.deepEqual(students.map((x) => x.fullName), copy)
})

test('web code is split into html, css and js; other code is one block', () => {
  const web = codeBlocks('web', JSON.stringify({ html: '<h1>Hi</h1>', css: 'h1{color:red}', js: '' }))
  assert.deepEqual(web, [{ label: 'HTML', text: '<h1>Hi</h1>' }, { label: 'CSS', text: 'h1{color:red}' }])
  assert.deepEqual(codeBlocks('python', "print('x')"), [{ label: 'Python', text: "print('x')" }])
  assert.deepEqual(codeBlocks('sql', 'SELECT 1'), [{ label: 'SQL', text: 'SELECT 1' }])
  assert.deepEqual(codeBlocks('web', 'not json'), [{ label: 'Code', text: 'not json' }])
})
