import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { buildIndex, indexPath, serialise } from '../../scripts/lesson-index.mjs'

test('the lesson index the local demo loads is up to date (run: npm run lesson-index)', () => {
  assert.equal(readFileSync(indexPath, 'utf8'), serialise(buildIndex()))
})

test('the index holds facts only: no lesson text, no solutions, no hidden task data', () => {
  const text = readFileSync(indexPath, 'utf8')
  for (const lesson of buildIndex()) {
    assert.ok(lesson.tasks.every((t) => Object.keys(t).every((k) => ['id', 'type', 'challenge'].includes(k))), lesson.id)
    assert.equal('story' in lesson, false)
  }
  assert.ok(!/"solution"|"hints"|"spec"/.test(text))
  assert.ok(text.length < 120 * 1024, `the index is ${text.length} bytes: it is meant to stay small (the limit was 60 kB until the two web courses added 19 lessons, then 80 kB, then 90 kB, then 100 kB until the Second PUC database course passed 12 lessons)`)
})
