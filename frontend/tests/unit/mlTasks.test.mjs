// The four machine-learning task types: one test per goal rule, what a student's page may and may not get, hostile answers, and
// the challenge (Bronze / Silver / Gold) rules. The checkers are pure and deterministic, so every number here is exact.
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkTask, emptyAnswer, hasAnswer, publicSpec, secretTexts, validateTask } from '../../src/tasks/checkers/index.js'
import { FIXTURES } from './taskFixtures.mjs'

const clone = (v) => JSON.parse(JSON.stringify(v))
const withGoals = (key, goals, extra = {}) => {
  const spec = clone(FIXTURES[key].spec)
  spec.goals = { ...spec.goals, ...goals }
  return Object.assign(spec, extra)
}
const ok = (type, spec, answer) => checkTask(type, spec, answer)

// ---- ml_classify ----------------------------------------------------------------------------------------------------
const C = FIXTURES.ml_classify
const goalOk = (res, rule) => res.details.goals.find((g) => g.rule === rule)?.ok

test('ml_classify: the model learns only from the examples taught, and the numbers are exact', () => {
  const res = ok('ml_classify', C.spec, C.solution)
  assert.equal(res.passed, true)
  assert.equal(res.details.taught, 4)
  assert.equal(res.details.hidden.total, 6)
  assert.equal(res.details.hidden.correct, 6)
  assert.equal(res.details.hidden.accuracy, 100)
  assert.deepEqual(res.details.hidden.confusion.counts, [[3, 0], [0, 3]])
  assert.equal(res.details.practice.accuracy, 100)
})

test('ml_classify: minAccuracy is judged on the hidden items (taught backwards gets 0%, one group only gets 50%)', () => {
  const back = ok('ml_classify', C.spec, C.wrong[2])
  assert.equal(back.details.hidden.accuracy, 0)
  assert.equal(goalOk(back, 'minAccuracy'), false)
  const lazy = ok('ml_classify', C.spec, { taught: { a1: 'apple', a2: 'apple', a3: 'apple' } })
  assert.equal(lazy.details.hidden.accuracy, 50)
  assert.equal(goalOk(lazy, 'minAccuracy'), false)
  // the threshold is exact: 5 of 6 is 83.3%, which meets 0.8 but not 0.9
  const spec = withGoals('ml_classify', { minAccuracy: 0.8 }, { model: { k: 1 } })
  spec.dataset.rows.find((r) => r.id === 'h1').x = { length: 18, roundness: 2 } // one hidden apple now looks like a banana
  assert.equal(ok('ml_classify', spec, C.solution).details.hidden.correct, 5)
  assert.equal(goalOk(ok('ml_classify', spec, C.solution), 'minAccuracy'), true)
  spec.goals.minAccuracy = 0.9
  assert.equal(goalOk(ok('ml_classify', spec, C.solution), 'minAccuracy'), false)
})

test('ml_classify: maxExamples, minExamples and minPerClass', () => {
  const six = { taught: { a1: 'apple', a2: 'apple', a3: 'apple', b1: 'banana', b2: 'banana', b3: 'banana' } }
  assert.equal(goalOk(ok('ml_classify', C.spec, six), 'maxExamples'), true)
  assert.equal(goalOk(ok('ml_classify', C.spec, C.wrong[3]), 'maxExamples'), false)
  assert.equal(goalOk(ok('ml_classify', C.spec, { taught: { a1: 'apple' } }), 'minExamples'), false)
  assert.equal(goalOk(ok('ml_classify', C.spec, C.wrong[1]), 'minPerClass'), false)
  assert.equal(goalOk(ok('ml_classify', C.spec, C.solution), 'minPerClass'), true)
})

test('ml_classify: findWrong needs a practice item the model really gets wrong', () => {
  const spec = withGoals('ml_classify', { findWrong: true }, { model: { k: 1 } })
  delete spec.goals.minAccuracy
  spec.dataset.rows.find((r) => r.id === 'b5').x = { length: 7, roundness: 9 } // a "banana" that looks like an apple
  const taught = C.solution.taught
  assert.equal(ok('ml_classify', spec, { taught, picked: 'b5' }).passed, true)
  assert.equal(ok('ml_classify', spec, { taught, picked: 'b5' }).details.picked.predicted, 'apple')
  assert.equal(ok('ml_classify', spec, { taught, picked: 'a5' }).passed, false) // predicted right
  assert.equal(ok('ml_classify', spec, { taught }).passed, false) // nothing picked
  assert.equal(ok('ml_classify', spec, { taught, picked: 'h4' }).passed, false) // not a practice item
  assert.equal(ok('ml_classify', spec, { taught: {}, picked: 'b5' }).passed, false) // a model with no examples says nothing
})

test('ml_classify: the page gets the pool without labels, the practice items with labels, and no hidden item or accuracy goal', () => {
  const pub = publicSpec('ml_classify', C.spec)
  const text = JSON.stringify(pub)
  assert.ok(pub.dataset.rows.filter((r) => C.spec.dataset.splits.train.includes(r.id)).every((r) => !('y' in r)))
  assert.ok(pub.dataset.rows.filter((r) => C.spec.dataset.splits.test.includes(r.id)).every((r) => 'y' in r))
  assert.equal(pub.hiddenCount, 6)
  for (const bad of ['hidden_test', 'minAccuracy', '"h1"', '"h6"', 'solution']) assert.ok(!text.includes(bad), bad)
  assert.equal(pub.goals.maxExamples, 6)
  for (const secret of secretTexts('ml_classify', C.spec)) assert.ok(!text.includes(secret))
})

test('ml_classify: hostile or broken answers fail, they never throw', () => {
  for (const bad of [null, 5, 'x', [], {}, { taught: [] }, { taught: { a1: 7 } }, { taught: { __proto__: 'x' } }, { taught: Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`z${i}`, 'apple'])) }, { taught: { a1: 'apple' }, picked: 7 }]) {
    assert.equal(ok('ml_classify', C.spec, bad).passed, false)
  }
  assert.equal(hasAnswer('ml_classify', C.spec, { taught: {} }), false)
  assert.equal(hasAnswer('ml_classify', C.spec, C.solution), true)
  assert.deepEqual(emptyAnswer('ml_classify', C.spec), { taught: {} })
})

test('ml_classify: a challenge needs Bronze to pass and counts the hidden accuracy or the examples used', () => {
  const spec = withGoals('ml_classify', {}, { challenge: { metric: 'examples', better: 'lower', tiers: { bronze: 6, silver: 4, gold: 2 } } })
  const four = ok('ml_classify', spec, C.solution)
  assert.equal(four.details.challenge.stars, 2)
  assert.equal(four.passed, true)
  assert.equal(four.details.challenge.value, 4)
  const two = ok('ml_classify', spec, { taught: { a1: 'apple', b1: 'banana' } })
  assert.equal(two.details.challenge.stars, 3)
  const tight = withGoals('ml_classify', {}, { challenge: { metric: 'examples', better: 'lower', tiers: { bronze: 3, silver: 2, gold: 1 } } })
  const missed = ok('ml_classify', tight, C.solution) // 4 examples: the goals are met but not even Bronze
  assert.equal(missed.passed, false)
  assert.equal(missed.details.challenge.stars, 0)
  assert.equal(publicSpec('ml_classify', spec).challenge.metric, 'examples')
  assert.ok(!JSON.stringify(publicSpec('ml_classify', spec)).includes('tiers'))
  const acc = withGoals('ml_classify', {}, { challenge: { metric: 'accuracy', better: 'higher', tiers: { bronze: 70, silver: 85, gold: 95 } } })
  assert.equal(ok('ml_classify', acc, C.solution).details.challenge.stars, 3)
  assert.deepEqual(validateTask('ml_classify', acc, C.solution), [])
})

test('ml_classify: authoring checks catch a goal that is too easy, borderline, or inconsistent', () => {
  const easy = withGoals('ml_classify', { minAccuracy: 0.5 })
  delete easy.goals.minPerClass
  assert.match(validateTask('ml_classify', easy, C.solution).join(' '), /first group still passes/)
  assert.match(validateTask('ml_classify', withGoals('ml_classify', { minAccuracy: 1 }), C.solution).join(' '), /room so the result is not borderline/)
  assert.match(validateTask('ml_classify', withGoals('ml_classify', { minExamples: 5, maxExamples: 3 }), C.solution).join(' '), /minExamples is more than maxExamples/)
  const noHidden = clone(C.spec)
  delete noHidden.dataset.splits.hidden_test
  assert.match(validateTask('ml_classify', noHidden, C.solution).join(' '), /needs a "hidden_test" split/)
  assert.match(validateTask('ml_classify', C.spec, { taught: { zzz: 'apple' } }).join(' '), /not in the pool/)
  assert.match(validateTask('ml_classify', { ...clone(C.spec), plot: ['length', 'length'] }, C.solution).join(' '), /two different numeric features/)
})

// ---- ml_tree ----------------------------------------------------------------------------------------------------------
const T = FIXTURES.ml_tree
const tGoal = (res, rule) => res.details.goals.find((g) => g.rule === rule)?.ok

test('ml_tree: training rows are scored too, hidden rows only as numbers, and the comparison appears only after passing', () => {
  const res = ok('ml_tree', T.spec, T.solution)
  assert.equal(res.passed, true)
  assert.equal(res.details.train.accuracy, 100)
  assert.equal(res.details.hidden.accuracy, 100)
  assert.deepEqual([res.details.depth, res.details.nodes], [1, 3])
  assert.equal(res.details.compare.auto.hidden, 100)
  assert.equal(res.details.compare.maxDepth, 1)
  assert.ok(res.details.compare.tree)
  const failed = ok('ml_tree', T.spec, T.wrong[1])
  assert.equal(failed.details.compare, undefined) // not passed: no comparison, no threshold
  assert.equal(failed.details.reveal, undefined)
  assert.ok(!JSON.stringify(failed.details).includes('"h1"')) // hidden rows are never named
})

test('ml_tree: each goal rule on its own', () => {
  const flip = { tree: T.wrong[2].tree }
  assert.equal(tGoal(ok('ml_tree', T.spec, flip), 'minAccuracy'), false)
  assert.equal(tGoal(ok('ml_tree', T.spec, flip), 'minTrainAccuracy'), false)
  assert.equal(tGoal(ok('ml_tree', T.spec, T.wrong[3]), 'complete'), false) // an unfinished leaf
  assert.equal(tGoal(ok('ml_tree', T.spec, T.wrong[5]), 'maxDepth'), false) // three questions in a row
  const small = withGoals('ml_tree', { maxDepth: 1, maxNodes: 3 })
  assert.equal(tGoal(ok('ml_tree', small, T.solution), 'maxNodes'), true)
  const deeper = { tree: { feature: 'length', threshold: 12, yes: { feature: 'roundness', threshold: 5, yes: { label: 'banana' }, no: { label: 'apple' } }, no: { label: 'banana' } } }
  assert.equal(tGoal(ok('ml_tree', small, deeper), 'maxDepth'), false)
  assert.equal(tGoal(ok('ml_tree', small, deeper), 'maxNodes'), false)
  assert.equal(tGoal(ok('ml_tree', withGoals('ml_tree', { maxNodes: 3 }), deeper), 'maxNodes'), false)
})

test('ml_tree: a question about a category and the ">" question both work', () => {
  const spec = clone(T.spec)
  spec.dataset.features.push({ name: 'colour', kind: 'categorical', values: ['red', 'yellow'] })
  for (const r of spec.dataset.rows) r.x.colour = r.y === 'apple' ? 'red' : 'yellow'
  assert.deepEqual(validateTask('ml_tree', spec, { tree: { feature: 'colour', category: 'red', yes: { label: 'apple' }, no: { label: 'banana' } } }), [])
  const more = { tree: { feature: 'length', op: '>', threshold: 12, yes: { label: 'banana' }, no: { label: 'apple' } } }
  assert.equal(ok('ml_tree', spec, more).passed, true)
  assert.equal(ok('ml_tree', spec, { tree: { feature: 'colour', threshold: 3, yes: { label: 'apple' }, no: { label: 'banana' } } }).details.invalid, true)
})

test('ml_tree: the page gets the training rows and the limits, nothing else', () => {
  const pub = publicSpec('ml_tree', T.spec)
  const text = JSON.stringify(pub)
  assert.equal(pub.dataset.rows.length, 8)
  assert.ok(pub.dataset.rows.every((r) => 'y' in r)) // the student needs the labels to build a tree
  assert.deepEqual(pub.goals, { maxDepth: 2 })
  assert.equal(pub.compare, true)
  for (const bad of ['hidden_test', 'minAccuracy', 'minTrainAccuracy', '"h1"', '"h4"']) assert.ok(!text.includes(bad), bad)
})

test('ml_tree: hostile trees fail without throwing', () => {
  let deep = { label: 'apple' }
  for (let i = 0; i < 5000; i++) deep = { feature: 'length', threshold: 1, yes: deep, no: { label: 'banana' } }
  for (const bad of [null, {}, { tree: 5 }, { tree: [] }, { tree: deep }, { tree: { feature: 'length', threshold: 'x', yes: {}, no: {} } }, { tree: { feature: 'length', threshold: NaN, yes: { label: 'apple' }, no: { label: 'banana' } } }, { tree: { label: { toString: 1 } } }]) {
    const res = ok('ml_tree', T.spec, bad)
    assert.equal(res.passed, false)
  }
  assert.equal(hasAnswer('ml_tree', T.spec, { tree: { label: null } }), false)
  assert.equal(hasAnswer('ml_tree', T.spec, T.solution), true)
  assert.deepEqual(emptyAnswer('ml_tree', T.spec), { tree: { label: null } })
})

test('ml_tree: authoring checks catch a goal that a single leaf reaches and a comparison tree that does worse than the goal', () => {
  const easy = withGoals('ml_tree', { minAccuracy: 0.5, minTrainAccuracy: 0.5 })
  assert.match(validateTask('ml_tree', easy, T.solution).join(' '), /single leaf/)
  assert.match(validateTask('ml_tree', T.spec, { tree: T.wrong[2].tree }).join(' '), /does not meet/)
  assert.match(validateTask('ml_tree', { ...clone(T.spec), goals: { maxDepth: 2 } }, T.solution).join(' '), /minAccuracy is required/)
})

test('ml_tree: a depth-limited challenge counts the hidden accuracy', () => {
  const spec = withGoals('ml_tree', {}, { challenge: { metric: 'nodes', better: 'lower', tiers: { bronze: 7, silver: 5, gold: 3 } } })
  const res = ok('ml_tree', spec, T.solution)
  assert.equal(res.details.challenge.stars, 3)
  assert.deepEqual(validateTask('ml_tree', spec, T.solution), [])
})

// ---- ml_intent -------------------------------------------------------------------------------------------------------------
const I = FIXTURES.ml_intent
const iGoal = (res, rule) => res.details.goals.find((g) => g.rule === rule)?.ok

test('ml_intent: rules and learning are both scored on the hidden phrases, side by side', () => {
  const res = ok('ml_intent', I.spec, I.solution)
  assert.equal(res.passed, true)
  assert.equal(res.details.hiddenTotal, 6)
  assert.ok(res.details.learn.correct > res.details.rules.correct)
  assert.equal(res.details.learn.correct, 6)
  assert.equal(res.details.rules.correct, 4) // "lunch" twice and "lost" twice; the two hours phrases match no keyword
})

test('ml_intent: each goal rule on its own', () => {
  assert.equal(iGoal(ok('ml_intent', I.spec, I.wrong[0]), 'minRules'), false)
  assert.equal(iGoal(ok('ml_intent', I.spec, I.wrong[1]), 'minPhrasesPerIntent'), false)
  const noRules = { rules: [], examples: I.solution.examples }
  assert.equal(iGoal(ok('ml_intent', I.spec, noRules), 'rulesAccuracy'), false)
  const rulesOnly = withGoals('ml_intent', { rulesAccuracy: 0.3 }, { goals: { rulesAccuracy: 0.3, learnBeatsRules: true } })
  assert.equal(iGoal(ok('ml_intent', rulesOnly, I.solution), 'learnBeatsRules'), true)
  // many good rules: the rules catch up with the learner, so "learning beats rules" no longer holds
  const strongRules = { ...I.solution, rules: [{ keyword: 'lunch', intent: 'lunch' }, { keyword: 'lost', intent: 'lost' }, { keyword: 'school', intent: 'hours' }, { keyword: 'lessons', intent: 'hours' }, { keyword: 'finish', intent: 'hours' }, { keyword: 'found', intent: 'lost' }, { keyword: 'find', intent: 'lost' }] }
  const res = ok('ml_intent', I.spec, strongRules)
  assert.equal(res.details.rules.correct, 6)
  assert.equal(iGoal(res, 'learnBeatsRules'), false)
})

test('ml_intent: invalid answers (unknown intent, too many rules or phrases, too-long text) fail', () => {
  assert.equal(ok('ml_intent', I.spec, I.wrong[2]).details.invalid, true)
  assert.equal(ok('ml_intent', I.spec, I.wrong[3]).details.invalid, true)
  const tooMany = { rules: Array.from({ length: 11 }, (_, i) => ({ keyword: `word${i}`, intent: 'lunch' })), examples: {} }
  assert.equal(ok('ml_intent', I.spec, tooMany).details.invalid, true)
  assert.equal(ok('ml_intent', I.spec, { rules: [], examples: { lunch: ['x'.repeat(200)] } }).details.invalid, true)
  assert.equal(ok('ml_intent', I.spec, { rules: [], examples: { lunch: [5] } }).details.invalid, true)
  for (const bad of [null, 7, 'x', [], { rules: 'a' }, { rules: [null] }, { examples: [] }]) assert.equal(ok('ml_intent', I.spec, bad).passed, false)
  // a half-filled row of the table is simply ignored
  assert.equal(ok('ml_intent', I.spec, { rules: [{ keyword: '', intent: 'lunch' }, { keyword: 'lunch', intent: '' }], examples: {} }).details.invalid, undefined)
})

test('ml_intent: Arabic phrases work the same way', () => {
  const spec = clone(I.spec)
  spec.intents = [{ id: 'hours', name: 'الدوام', reply: 'يبدأ الدوام في الثامنة.' }, { id: 'lunch', name: 'الغداء', reply: 'الغداء في الثانية عشرة.' }]
  spec.practice = [{ text: 'متى يبدأ الدوام؟', intent: 'hours' }, { text: 'أين نأكل الغداء؟', intent: 'lunch' }]
  spec.hiddenPhrases = [{ text: 'متى ينتهي الدوام اليوم؟', intent: 'hours' }, { text: 'ما هو الغداء اليوم؟', intent: 'lunch' }]
  spec.goals = { learnAccuracy: 1 }
  const solution = { rules: [], examples: { hours: ['متى يبدأ الدوام', 'ما موعد الدوام'], lunch: ['أين نأكل الغداء', 'ماذا في الغداء'] } }
  const res = ok('ml_intent', spec, solution)
  assert.equal(res.details.learn.correct, 2)
})

test('ml_intent: the page gets the intents, replies and practice phrases, not the hidden phrases or accuracy goals', () => {
  const pub = publicSpec('ml_intent', I.spec)
  const text = JSON.stringify(pub)
  assert.equal(pub.hiddenCount, 6)
  assert.equal(pub.practice.length, 4)
  assert.deepEqual(pub.goals, { minRules: 2, minPhrasesPerIntent: 2, learnBeatsRules: true })
  for (const bad of ['hiddenPhrases', 'learnAccuracy', 'rulesAccuracy', 'water bottle', 'What is for lunch']) assert.ok(!text.includes(bad), bad)
  for (const secret of secretTexts('ml_intent', I.spec)) assert.ok(!text.includes(secret))
})

test('ml_intent: the hidden phrases must be new (not also practice phrases)', () => {
  const spec = clone(I.spec)
  spec.hiddenPhrases[0] = { text: 'what time does school start?', intent: 'hours' }
  assert.match(validateTask('ml_intent', spec, I.solution).join(' '), /also a practice phrase/)
})

// ---- ai_check ---------------------------------------------------------------------------------------------------------------
const A = FIXTURES.ai_check

test('ai_check: every claim and the "how to check" question must be right; a reason shows only for a claim answered right', () => {
  assert.equal(ok('ai_check', A.spec, A.solution).passed, true)
  const part = ok('ai_check', A.spec, A.wrong[1]) // c2 wrong
  assert.equal(part.passed, false)
  assert.deepEqual(part.details.claims.map((c) => c.ok), [true, false, true])
  assert.ok(part.details.claims[0].reason)
  assert.equal(part.details.claims[1].reason, undefined)
  assert.equal(ok('ai_check', A.spec, A.wrong[2]).details.how.ok, false)
  assert.equal(ok('ai_check', A.spec, A.wrong[3]).details.answered, 0)
})

test('ai_check: the page gets the claims as text only', () => {
  const pub = publicSpec('ai_check', A.spec)
  const text = JSON.stringify(pub)
  assert.deepEqual(pub.claims.map((c) => Object.keys(c).sort()), [['id', 'text'], ['id', 'text'], ['id', 'text']])
  for (const bad of ['verdict', 'reason', 'Cheese is a joke', 'separate source', 'explanation', '"correct"']) assert.ok(!text.includes(bad), bad)
})

test('ai_check: authoring checks', () => {
  const same = clone(A.spec)
  same.claims.forEach((c) => { c.verdict = 'correct' })
  assert.match(validateTask('ai_check', same, A.solution).join(' '), /all have the same verdict|at least one claim that is not correct/)
  const few = clone(A.spec)
  few.claims = few.claims.slice(0, 2)
  assert.match(validateTask('ai_check', few, A.solution).join(' '), /3 to 8 claims/)
  const noReason = clone(A.spec)
  delete noReason.claims[0].reason
  assert.match(validateTask('ai_check', noReason, A.solution).join(' '), /every claim needs/)
})

// ---- all four ---------------------------------------------------------------------------------------------------------------
test('the machine-learning answers are plain JSON that survives a round trip through storage', () => {
  for (const key of ['ml_classify', 'ml_tree', 'ml_intent', 'ai_check']) {
    const f = FIXTURES[key]
    const stored = JSON.parse(JSON.stringify(f.solution))
    assert.equal(checkTask(key, f.spec, stored).passed, true, key)
    assert.equal(JSON.stringify(stored), JSON.stringify(f.solution))
  }
})

test('the same answer always gives the same result (no randomness anywhere)', () => {
  for (const key of ['ml_classify', 'ml_tree', 'ml_intent', 'ai_check']) {
    const f = FIXTURES[key]
    assert.equal(JSON.stringify(checkTask(key, f.spec, f.solution)), JSON.stringify(checkTask(key, f.spec, f.solution)))
    for (const w of f.wrong) assert.equal(JSON.stringify(checkTask(key, f.spec, w)), JSON.stringify(checkTask(key, f.spec, w)))
  }
})
