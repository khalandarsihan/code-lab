// The course AI Awareness: its place in the catalogue, the shape of its six lessons, cautious tags, Arabic titles, the made-up-data rules,
// and that the committed lesson files are exactly what scripts/ai-awareness writes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { categoriesOf, filterCourses } from '../../src/courses/catalogue.js'
import { publicSpec, secretTexts } from '../../src/tasks/checkers/index.js'

const root = new URL('../../', import.meta.url)
const courses = JSON.parse(readFileSync(new URL('../../../codelab/data/courses.json', import.meta.url), 'utf8'))
const course = courses.find((c) => c.slug === 'ai-awareness')
const LESSONS = ['aw-01-what-is-ai', 'aw-02-teach-a-classifier', 'aw-03-decision-trees', 'aw-04-chatbots-rules-or-learning', 'aw-05-can-we-trust-ai-answers', 'aw-06-mini-challenges']
const lessons = LESSONS.map((id) => JSON.parse(readFileSync(new URL(`src/lessons/${id}.json`, root), 'utf8')))
const asCatalogue = courses.map((c) => ({ slug: c.slug, title: c.title, description: c.description, category: c.category, gradeBand: c.grade_band }))

test('the course is in the catalogue: Grades 5-8, the AI & Data chip, found by the grade dropdown for 5, 6, 7 and 8 only', () => {
  assert.equal(course.grade_band, 'Grades 5-8')
  assert.equal(course.category, 'AI & Data')
  assert.ok(categoriesOf(asCatalogue).some((c) => c.name === 'AI & Data'))
  for (const g of [5, 6, 7, 8]) assert.ok(filterCourses(asCatalogue, { grade: g, category: 'AI & Data' }).some((c) => c.slug === 'ai-awareness'), `grade ${g}`)
  for (const g of [4, 9, 12]) assert.ok(!filterCourses(asCatalogue, { grade: g }).some((c) => c.slug === 'ai-awareness'), `grade ${g}`)
  assert.ok(course.ar.title && course.ar.description)
})

test('six lessons of 3 to 5 tasks, in order, each with an Arabic title and story and learning objectives', () => {
  assert.equal(lessons.length, 6)
  for (const l of lessons) {
    assert.equal(l.course, 'ai-awareness')
    assert.ok(l.tasks.length >= 3 && l.tasks.length <= 5, l.id)
    assert.ok(l.ar.title && l.ar.story, l.id)
    assert.ok(l.learning_objectives.length >= 3, l.id)
    for (const t of l.tasks) assert.ok(t.ar?.instruction && t.ar?.hints?.length, `${l.id}/${t.id} has Arabic text`)
  }
})

test('each lesson uses the task types the course promises', () => {
  const types = (i) => new Set(lessons[i].tasks.map((t) => t.type))
  assert.ok(types(0).has('sort') && types(0).has('match') && types(0).has('mcq'))
  assert.ok(types(1).has('ml_classify') && lessons[1].tasks.some((t) => t.spec.goals?.findWrong))
  assert.ok(types(2).has('ml_tree') && lessons[2].tasks.some((t) => t.spec.compare))
  assert.ok(types(3).has('ml_intent') && types(3).has('mcq'))
  assert.equal(lessons[4].tasks.filter((t) => t.type === 'ai_check').length, 3)
  assert.ok(types(4).has('sort'))
  assert.ok(lessons[5].tasks.filter((t) => t.spec.challenge).length >= 3)
  for (const t of lessons[5].tasks.filter((x) => x.spec.challenge)) assert.deepEqual(Object.keys(t.spec.challenge.tiers), ['bronze', 'silver', 'gold'])
})

test('curriculum tags are cautious ("Topics related to ...") and say nothing about an official alignment', () => {
  for (const tag of [...course.curriculum_tags, ...lessons.flatMap((l) => l.curriculum_tags ?? [])]) {
    assert.match(tag, /^Topics related to /)
    assert.doesNotMatch(tag, /aligned|official|approved|endorse|follows the/i)
  }
})

test('the data is made up: no hidden item, goal figure or solution in any public spec, and no real-looking people, links or brands', () => {
  const everything = JSON.stringify(lessons)
  assert.doesNotMatch(everything, /https?:|www\./i)
  assert.doesNotMatch(everything, /\b(google|openai|chatgpt|gemini|claude|siri|alexa|facebook|whatsapp|youtube)\b/i)
  for (const l of lessons) {
    for (const t of l.tasks) {
      const pub = JSON.stringify(publicSpec(t.type, t.spec))
      for (const s of secretTexts(t.type, t.spec)) assert.ok(!pub.includes(s), `${l.id}/${t.id} leaks ${String(s).slice(0, 30)}`)
      if (t.type?.startsWith('ml_')) for (const bad of ['hidden_test', 'minAccuracy', 'rulesAccuracy', 'learnAccuracy', 'tiers']) assert.ok(!pub.includes(bad), `${t.id}: ${bad}`)
    }
  }
})

test('the datasets hold no personal data and no photos: only invented numbers, captions and drawn shapes', () => {
  for (const l of lessons) for (const t of l.tasks) {
    const ds = t.spec.dataset
    if (!ds) continue
    for (const r of ds.rows) {
      assert.ok(Object.keys(r).every((k) => ['id', 'x', 'y', 'show'].includes(k)))
      assert.ok(Object.keys(r.show ?? {}).every((k) => ['shape', 'colour', 'size', 'caption', 'ar'].includes(k)))
    }
  }
})

test('the committed lesson files are what scripts/ai-awareness writes (npm run build-ai-lessons)', () => {
  execFileSync(process.execPath, ['scripts/build-ai-lessons.mjs', '--check'], { cwd: new URL('.', root), stdio: 'pipe' })
})
