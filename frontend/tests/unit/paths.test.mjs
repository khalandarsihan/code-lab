import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { groupByPath, levelRank, levelToOpen, levelsOf, neighbours, pathProblems } from '../../src/courses/paths.js'

const c = (slug, path, level, extra = {}) => ({ slug, path, level, status: 'not_started', ...extra })
const py = [c('python-basics', 'python', 'beginner'), c('python-intermediate', 'python', 'intermediate'), c('python-advanced', 'python', 'advanced')]

test('levels are ordered beginner, intermediate, advanced; unknown sorts last', () => {
  assert.deepEqual(['advanced', 'beginner', 'x', 'intermediate'].sort((a, b) => levelRank(a) - levelRank(b)), ['beginner', 'intermediate', 'advanced', 'x'])
  assert.deepEqual(levelsOf([py[2], py[0], c('sql', null, null), py[1]], 'python').map((x) => x.slug), py.map((x) => x.slug))
  assert.deepEqual(levelsOf(py, null), [])
})

test('previous and next level stay on the path and are null at the ends', () => {
  assert.deepEqual(neighbours(py, 'python-basics'), { previous: null, next: py[1] })
  assert.deepEqual(neighbours(py, 'python-intermediate'), { previous: py[0], next: py[2] })
  assert.deepEqual(neighbours(py, 'python-advanced'), { previous: py[1], next: null })
  assert.deepEqual(neighbours([...py, c('sql', null, null)], 'sql'), { previous: null, next: null })
  assert.deepEqual(neighbours(py, 'nope'), { previous: null, next: null })
})

test('the catalogue gets one item per path and keeps plain courses; a path alone in the whole catalogue stays a plain course', () => {
  const sql = c('sql', null, null)
  const items = groupByPath([py[1], sql, py[0]], [...py, sql])
  assert.deepEqual(items.map((i) => i.kind), ['path', 'course'])
  assert.deepEqual(items[0].levels.map((x) => x.slug), ['python-basics', 'python-intermediate'])
  assert.equal(groupByPath([py[0]], [py[0], sql])[0].kind, 'course') // a path with one course overall
  assert.equal(groupByPath([py[0]], py)[0].kind, 'path') // filtered down to one level, but the path has three
})

test('the level to open is the one in progress, else the first not finished', () => {
  const l = [c('a', 'p', 'beginner', { status: 'completed' }), c('b', 'p', 'intermediate'), c('c', 'p', 'advanced', { status: 'in_progress' })]
  assert.equal(levelToOpen(l).slug, 'c')
  assert.equal(levelToOpen(l.slice(0, 2)).slug, 'b')
  assert.equal(levelToOpen(l.slice(0, 1)).slug, 'a')
})

test('path metadata is checked', () => {
  const ok = [c('b', 'python', 'beginner'), { ...c('i', 'python', 'intermediate'), recommendedPrerequisite: 'b' }]
  assert.deepEqual(pathProblems(ok), [])
  assert.deepEqual(pathProblems([c('x', null, null)]), [])
  assert.match(pathProblems([c('x', null, 'beginner')])[0], /no path/)
  assert.match(pathProblems([c('x', 'p', 'expert')])[0], /level must be/)
  assert.match(pathProblems([c('a', 'p', 'beginner'), c('b', 'p', 'beginner')]).join(), /already has a beginner/)
  assert.match(pathProblems([{ ...c('a', 'p', 'beginner'), recommendedPrerequisite: 'a' }]).join(), /own prerequisite/)
  assert.match(pathProblems([{ ...c('a', 'p', 'beginner'), recommendedPrerequisite: 'zzz' }]).join(), /not a course/)
  assert.match(pathProblems([c('o', 'q', 'beginner'), { ...c('a', 'p', 'intermediate'), recommendedPrerequisite: 'o' }]).join(), /not on the p path/)
  assert.match(pathProblems([c('b', 'p', 'beginner'), { ...c('a', 'p', 'beginner', {}), slug: 'a2', recommendedPrerequisite: 'b' }]).join(), /lower level/)
})

test('the built-in courses file has valid path metadata and attaches Python Basics to the python path as beginner', () => {
  const courses = JSON.parse(readFileSync(new URL('../../../codelab/data/courses.json', import.meta.url), 'utf8'))
  assert.deepEqual(pathProblems(courses.map((x) => ({ slug: x.slug, path: x.path, level: x.level, recommendedPrerequisite: x.recommended_prerequisite }))), [])
  const basics = courses.find((x) => x.slug === 'python-basics')
  assert.deepEqual([basics.path, basics.level], ['python', 'beginner'])
})
