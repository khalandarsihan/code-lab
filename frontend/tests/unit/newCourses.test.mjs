// The two courses added in Job 6 (Robotics and Society, Smart Systems and Automation): data checks that need no browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GRADES, categoriesOf, coversGrade, filterCourses } from '../../src/courses/catalogue.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const courses = JSON.parse(readFileSync(join(root, '..', 'codelab', 'data', 'courses.json'), 'utf8')).map((c) => ({ ...c, gradeBand: c.grade_band }))
const lessonsOf = (slug) => readdirSync(join(root, 'src', 'lessons')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(root, 'src', 'lessons', f), 'utf8'))).filter((l) => l.course === slug)

const NEW = {
  'robotics-society': { band: 'Grades 6-12', grades: [6, 7, 8, 9, 10, 11, 12], lessons: 5, tasks: [3, 5], types: ['mcq', 'match', 'sort', 'hotspot', 'scenario', 'fillblanks'] },
  'smart-systems': { band: 'Grades 9-11', grades: [9, 10, 11], lessons: 6, tasks: [4, 6], types: ['mcq', 'match', 'sort', 'fillblanks', 'automation', 'trace_table'] },
}

for (const [slug, want] of Object.entries(NEW)) {
  test(`${slug}: course data, Robotics chip and the grade dropdown`, () => {
    const course = courses.find((c) => c.slug === slug)
    assert.ok(course, 'course exists in courses.json')
    assert.equal(course.category, 'Robotics')
    assert.equal(course.grade_band, want.band)
    assert.ok(course.ar?.title && course.ar?.description, 'Arabic title and description')
    assert.ok(categoriesOf(courses).some((c) => c.name === 'Robotics'))
    for (const grade of GRADES) {
      const shown = filterCourses(courses, { grade }).some((c) => c.slug === slug)
      assert.equal(shown, want.grades.includes(grade), `grade ${grade}`)
      if (want.grades.includes(grade)) assert.ok(filterCourses(courses, { grade, category: 'Robotics' }).some((c) => c.slug === slug), `grade ${grade} under the Robotics chip`)
    }
    assert.ok(want.grades.every((g) => coversGrade(course, g)))
  })

  test(`${slug}: lessons, task counts, Arabic titles, allowed task types`, () => {
    const lessons = lessonsOf(slug)
    assert.equal(lessons.length, want.lessons)
    for (const l of lessons) {
      assert.ok(l.ar?.title, `${l.id} has an Arabic title`)
      assert.ok(l.tasks.length >= want.tasks[0] && l.tasks.length <= want.tasks[1], `${l.id}: ${l.tasks.length} tasks`)
      assert.ok(Array.isArray(l.learning_objectives) && l.learning_objectives.length > 0)
      for (const t of l.tasks) assert.ok(want.types.includes(t.type), `${l.id}/${t.id}: type ${t.type}`)
    }
  })
}

test('robotics-society: flagged for teacher review, safety note, balanced wording', () => {
  const lessons = lessonsOf('robotics-society')
  assert.ok(courses.find((c) => c.slug === 'robotics-society').teacher_review_recommended === true)
  assert.ok(lessons.every((l) => l.teacher_review_recommended === true))
  const safe = lessons.find((l) => l.id === 'rs-02-safe-robots')
  assert.match(safe.support_note, /teacher/i)
  assert.match(safe.support_note, /low-voltage/i)
  assert.match(safe.story, /low-voltage/i)
  // tags are cautious: every one starts "Topics related to" and none claims alignment
  for (const tag of [...courses.find((c) => c.slug === 'robotics-society').curriculum_tags, ...lessons.flatMap((l) => l.curriculum_tags ?? [])]) {
    assert.match(tag, /^Topics related to /)
    assert.doesNotMatch(tag, /aligned|official|approved|endorsed/i)
  }
})

test('smart-systems: the lesson mix, the hidden scenarios and the figures', () => {
  const lessons = lessonsOf('smart-systems')
  const tasks = lessons.flatMap((l) => l.tasks)
  assert.ok(tasks.filter((t) => t.type === 'automation').length >= 10)
  assert.ok(tasks.filter((t) => t.type === 'trace_table').length >= 3)
  assert.ok(tasks.filter((t) => t.spec?.figure?.type === 'flowchart').length >= 3)
  // lesson 5 (the greenhouse) and lesson 6 test generality with hidden scenarios
  for (const id of ['sm-05-smart-greenhouse', 'sm-06-mini-projects']) {
    const l = lessons.find((x) => x.id === id)
    assert.ok(l.tasks.filter((t) => t.type === 'automation').every((t) => (t.spec.hiddenScenarios ?? []).length >= 1), id)
  }
  assert.ok(lessons.find((l) => l.id === 'sm-05-smart-greenhouse').tasks.some((t) => (t.spec.hiddenScenarios ?? []).length >= 3))
  // cautious tags
  for (const tag of [...courses.find((c) => c.slug === 'smart-systems').curriculum_tags, ...lessons.flatMap((l) => l.curriculum_tags ?? [])]) {
    assert.match(tag, /^Topics related to /)
    assert.doesNotMatch(tag, /aligned|official|approved|endorsed/i)
  }
})
