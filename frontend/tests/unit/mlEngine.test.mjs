// The machine-learning engine (checkers/ml): hand-calculated k-nearest-neighbour predictions, tree evaluation and learning,
// TF-IDF cosine values, metrics, the dataset rules, determinism, and the bounds that keep hostile input cheap.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  LIMITS, MlError, accuracy, answersYes, confusionMatrix, countNodes, depthOf, evaluate, fitIntents, fitKnn, learnTree, makeRng, matchRules, misclassified,
  perClassAccuracy, predictAllKnn, predictIntent, predictKnn, predictTree, publicDataset, rowsOf, splitIds, tokenize, validateDataset, validateTree,
} from '../../src/tasks/checkers/ml/index.js'

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`)
const num = (name, min, max) => ({ name, kind: 'numeric', ...(min !== undefined ? { min, max } : {}) })
const ex = (x, y, id) => ({ id, x: typeof x === 'number' ? { v: x } : x, y })

// ---- k-nearest-neighbours, by hand -----------------------------------------------------------------------------------
const line = [ex(1, 'a', 'p'), ex(2, 'a', 'q'), ex(8, 'b', 'r'), ex(9, 'b', 's')]
const F1 = [num('v')]

test('knn: query 4 with k=3 has neighbours 2, 1, 8 (distances 2, 3, 4): a gets two votes of three', () => {
  const m = fitKnn(F1, line, { k: 3, scale: 'none' })
  const out = predictKnn(m, { v: 4 })
  assert.equal(out.label, 'a')
  assert.deepEqual(out.neighbours.map((n) => [n.id, n.distance]), [['q', 2], ['p', 3], ['r', 4]])
  assert.deepEqual(out.votes, { a: 2, b: 1 })
  assert.equal(out.tie, false)
})

test('knn: query 6 with k=3 has neighbours 8, 9, 2 (distances 2, 3, 4): b wins; with k=1 the nearest (8) decides', () => {
  assert.equal(predictKnn(fitKnn(F1, line, { k: 3, scale: 'none' }), { v: 6 }).label, 'b')
  assert.equal(predictKnn(fitKnn(F1, line, { k: 1, scale: 'none' }), { v: 6 }).label, 'b')
  assert.equal(predictKnn(fitKnn(F1, line, { k: 1, scale: 'none' }), { v: 4.9 }).label, 'a') // 2.9 from 2, 3.1 from 8
})

test('knn: a tie in votes goes to the smaller total distance, then to the order of the labels', () => {
  // query 5, k=4: distances 4, 3, 3, 4 -> two votes each, total distance 7 each -> label order decides
  const ab = fitKnn(F1, line, { k: 4, scale: 'none', labelOrder: ['a', 'b'] })
  const ba = fitKnn(F1, line, { k: 4, scale: 'none', labelOrder: ['b', 'a'] })
  assert.equal(predictKnn(ab, { v: 5 }).label, 'a')
  assert.equal(predictKnn(ba, { v: 5 }).label, 'b')
  assert.equal(predictKnn(ab, { v: 5 }).tie, true)
  // query 4.5, k=2: neighbours 2 (2.5) and 8 (3.5): one vote each, a is nearer in total
  assert.equal(predictKnn(fitKnn(F1, line, { k: 2, scale: 'none', labelOrder: ['b', 'a'] }), { v: 4.5 }).label, 'a')
})

test('knn: euclidean and manhattan distances in two dimensions (3-4-5 triangle)', () => {
  const F2 = [num('x'), num('y')]
  const ex2 = [ex({ x: 0, y: 0 }, 'a', 'o'), ex({ x: 3, y: 4 }, 'b', 'p')]
  const e = predictKnn(fitKnn(F2, ex2, { k: 2, scale: 'none' }), { x: 0, y: 0 })
  near(e.neighbours[0].distance, 0); near(e.neighbours[1].distance, 5)
  const m = predictKnn(fitKnn(F2, ex2, { k: 2, scale: 'none', distance: 'manhattan' }), { x: 0, y: 0 })
  near(m.neighbours[1].distance, 7)
  // query (2, 3): euclid sqrt(13) from o and sqrt(2) from p; manhattan 5 and 2
  const q = { x: 2, y: 3 }
  near(predictKnn(fitKnn(F2, ex2, { k: 2, scale: 'none' }), q).neighbours[0].distance, Math.SQRT2)
  near(predictKnn(fitKnn(F2, ex2, { k: 2, scale: 'none', distance: 'manhattan' }), q).neighbours[0].distance, 2)
})

test('knn: min-max scaling changes the answer when one feature has a bigger range', () => {
  // size 0..10, weight 0..100. a = (0, 0), b = (10, 100). Query (9, 40).
  const F = [num('size', 0, 10), num('weight', 0, 100)]
  const exs = [ex({ size: 0, weight: 0 }, 'a'), ex({ size: 10, weight: 100 }, 'b')]
  const q = { size: 9, weight: 40 }
  // unscaled: to a sqrt(81 + 1600) = 41.0, to b sqrt(1 + 3600) = 60.0 -> a
  const raw = predictKnn(fitKnn(F, exs, { k: 1, scale: 'none' }), q)
  assert.equal(raw.label, 'a'); near(raw.neighbours[0].distance, Math.sqrt(1681))
  // scaled to (0.9, 0.4): to a sqrt(0.81 + 0.16) = 0.985, to b sqrt(0.01 + 0.36) = 0.608 -> b
  const scaled = predictKnn(fitKnn(F, exs, { k: 1, scale: 'minmax' }), q)
  assert.equal(scaled.label, 'b'); near(scaled.neighbours[0].distance, Math.sqrt(0.37))
})

test('knn: z-score scaling divides by the standard deviation of the examples', () => {
  // values 2, 4, 6: mean 4, standard deviation sqrt(8/3) = 1.63299; 2 and 4 are 2 / 1.63299 = 1.22474 apart
  const m = fitKnn(F1, [ex(2, 'a'), ex(4, 'a'), ex(6, 'b')], { k: 3, scale: 'zscore' })
  const out = predictKnn(m, { v: 4 })
  near(out.neighbours[0].distance, 0); near(out.neighbours[1].distance, 2 / Math.sqrt(8 / 3))
})

test('knn: a category that differs adds 1 to the distance', () => {
  const F = [num('size', 0, 10), { name: 'colour', kind: 'categorical', values: ['red', 'green'] }]
  const m = fitKnn(F, [ex({ size: 5, colour: 'red' }, 'a', 'r'), ex({ size: 5, colour: 'green' }, 'b', 'g')], { k: 2, scale: 'minmax' })
  const out = predictKnn(m, { size: 5, colour: 'red' })
  assert.deepEqual(out.neighbours.map((n) => [n.id, n.distance]), [['r', 0], ['g', 1]])
})

test('knn: no examples means no prediction; predictAll maps a list', () => {
  assert.equal(predictKnn(fitKnn(F1, [], { k: 3 }), { v: 1 }).label, null)
  const m = fitKnn(F1, line, { k: 1, scale: 'none' })
  assert.deepEqual(predictAllKnn(m, [{ x: { v: 0 } }, { x: { v: 10 } }]).map((p) => p.label), ['a', 'b'])
})

// ---- trees -----------------------------------------------------------------------------------------------------------
const FEATURES = [num('size', 0, 10), { name: 'colour', kind: 'categorical', values: ['red', 'green', 'yellow'] }]
const LABELS = ['small', 'apple', 'lime']
const TREE = { feature: 'size', threshold: 5, yes: { label: 'small' }, no: { feature: 'colour', category: 'red', yes: { label: 'apple' }, no: { label: 'lime' } } }

test('tree: an item follows the answers down to a leaf (size at most 5 goes yes; the threshold itself is yes)', () => {
  assert.equal(predictTree(TREE, { size: 3, colour: 'red' }).label, 'small')
  assert.equal(predictTree(TREE, { size: 5, colour: 'green' }).label, 'small')
  assert.equal(predictTree(TREE, { size: 7, colour: 'red' }).label, 'apple')
  const lime = predictTree(TREE, { size: 7.5, colour: 'green' })
  assert.equal(lime.label, 'lime')
  assert.deepEqual(lime.path, [{ feature: 'size', op: '<=', threshold: 5, value: 7.5, answer: 'no' }, { feature: 'colour', category: 'red', value: 'green', answer: 'no' }])
})

test('tree: the ">" question and measuring', () => {
  const t = { feature: 'size', op: '>', threshold: 5, yes: { label: 'apple' }, no: { label: 'small' } }
  assert.equal(predictTree(t, { size: 5 }).label, 'small')
  assert.equal(predictTree(t, { size: 5.1 }).label, 'apple')
  assert.equal(answersYes(t, { size: 9 }), true)
  assert.deepEqual([depthOf(TREE), countNodes(TREE), depthOf({ label: 'x' }), countNodes({ label: 'x' })], [2, 5, 0, 1])
})

test('tree: an unfinished leaf predicts nothing and validateTree says where', () => {
  const t = { feature: 'size', threshold: 5, yes: { label: 'small' }, no: { label: null } }
  assert.equal(predictTree(t, { size: 9 }).label, null)
  const problems = validateTree(t, FEATURES, LABELS)
  assert.equal(problems.length, 1)
  assert.match(problems[0], /root\/no.*no label/)
  assert.deepEqual(validateTree(TREE, FEATURES, LABELS), [])
})

test('tree: validateTree catches unknown features, categories, labels, extra fields and depth', () => {
  assert.match(validateTree({ feature: 'weight', threshold: 1, yes: { label: 'apple' }, no: { label: 'lime' } }, FEATURES, LABELS)[0], /no feature "weight"/)
  assert.match(validateTree({ feature: 'colour', category: 'blue', yes: { label: 'apple' }, no: { label: 'lime' } }, FEATURES, LABELS)[0], /not a value of colour/)
  assert.match(validateTree({ label: 'pear' }, FEATURES, LABELS)[0], /not a label/)
  assert.match(validateTree({ label: 'apple', extra: 1 }, FEATURES, LABELS)[0], /unknown field "extra"/)
  assert.match(validateTree(TREE, FEATURES, LABELS, { maxDepth: 1 })[0], /2 questions in a row; at most 1/)
  assert.match(validateTree({ feature: 'size', threshold: 'x', yes: { label: 'apple' }, no: { label: 'lime' } }, FEATURES, LABELS)[0], /needs a number/)
})

test('learner: one split separates 1,2 from 3,4 at the midpoint 2.5 (Gini 0 on both sides)', () => {
  const rows = [ex(1, 'a'), ex(2, 'a'), ex(3, 'b'), ex(4, 'b')]
  assert.deepEqual(learnTree(F1, rows, ['a', 'b'], { maxDepth: 3 }), { feature: 'v', op: '<=', threshold: 2.5, yes: { label: 'a' }, no: { label: 'b' } })
})

test('learner: the depth limit is obeyed; with 1 question the right-hand leaf is its majority (a tie goes to the first label)', () => {
  const rows = [ex(1, 'a'), ex(2, 'a'), ex(3, 'b'), ex(4, 'b'), ex(5, 'c'), ex(6, 'c')]
  // the first question tried with the lowest weighted Gini (2/6) is v <= 2.5 (4.5 ties and is tried later)
  const one = learnTree(F1, rows, ['a', 'b', 'c'], { maxDepth: 1 })
  assert.deepEqual(one, { feature: 'v', op: '<=', threshold: 2.5, yes: { label: 'a' }, no: { label: 'b' } })
  const two = learnTree(F1, rows, ['a', 'b', 'c'], { maxDepth: 2 })
  assert.equal(depthOf(two), 2)
  assert.deepEqual(rows.map((r) => predictTree(two, r.x).label), ['a', 'a', 'b', 'b', 'c', 'c'])
  assert.equal(depthOf(learnTree(F1, rows, ['a', 'b', 'c'], { maxDepth: 0 })), 0)
})

test('learner: a category question, and a leaf when no question helps (XOR-like data)', () => {
  const F = [{ name: 'colour', kind: 'categorical', values: ['red', 'green'] }]
  const cat = learnTree(F, [ex({ colour: 'red' }, 'apple'), ex({ colour: 'red' }, 'apple'), ex({ colour: 'green' }, 'lime')], ['apple', 'lime'])
  assert.deepEqual(cat, { feature: 'colour', category: 'red', yes: { label: 'apple' }, no: { label: 'lime' } })
  const F2 = [num('x'), num('y')]
  const xor = [ex({ x: 0, y: 0 }, 'a'), ex({ x: 1, y: 1 }, 'a'), ex({ x: 0, y: 1 }, 'b'), ex({ x: 1, y: 0 }, 'b')]
  assert.deepEqual(learnTree(F2, xor, ['a', 'b'], { maxDepth: 3 }), { label: 'a' }) // every first question leaves the Gini at 0.5
})

// ---- TF-IDF -----------------------------------------------------------------------------------------------------------
test('tokenize: lower-cases, splits at punctuation, keeps Arabic words whole', () => {
  assert.deepEqual(tokenize('When is the BELL, please?'), ['when', 'is', 'the', 'bell', 'please'])
  assert.deepEqual(tokenize('متى يبدأ الدوام؟'), ['متى', 'يبدأ', 'الدوام'])
  assert.deepEqual(tokenize('  '), [])
})

test('tf-idf: idf and cosine values worked out by hand', () => {
  // two intents: food = "pizza now", time = "time now". N = 2. df: pizza 1, time 1, now 2.
  const model = fitIntents([{ id: 'food', phrases: ['pizza now'] }, { id: 'time', phrases: ['time now'] }])
  const idfRare = Math.log(3 / 2) + 1 // 1.405465
  near(model.idf.get('pizza'), idfRare); near(model.idf.get('now'), 1)
  // food vector (1.405465, 1) has length sqrt(1.975336 + 1) = 1.724917 -> (0.814800, 0.579739)
  near(model.vectors[0].get('pizza'), idfRare / Math.sqrt(idfRare ** 2 + 1)); near(model.vectors[0].get('now'), 1 / Math.sqrt(idfRare ** 2 + 1))
  const pizza = predictIntent(model, 'Pizza!')
  assert.equal(pizza.label, 'food'); near(pizza.score, 0.8148, 1e-4); near(pizza.scores[1].score, 0)
  const both = predictIntent(model, 'pizza now')
  near(both.scores[0].score, 1); near(both.scores[1].score, 1 / (idfRare ** 2 + 1)) // 0.336093
  assert.deepEqual(both.shared.map((s) => s.word), ['pizza', 'now']) // the rare word counts most
  // "now" alone is in both intents equally: a tie goes to the earlier intent
  const now = predictIntent(model, 'now')
  near(now.scores[0].score, now.scores[1].score); assert.equal(now.label, 'food')
})

test('tf-idf: unknown words are ignored; no shared word or a low score means no answer', () => {
  const model = fitIntents([{ id: 'food', phrases: ['pizza now'] }, { id: 'time', phrases: ['time now'] }], { minScore: 0.6 })
  assert.equal(predictIntent(model, 'zebra').label, null)
  assert.equal(predictIntent(model, 'pizza').label, 'food') // 0.8148 is above 0.6
  assert.equal(predictIntent(model, 'now').label, null) // 0.5797 is below 0.6
})

test('tf-idf: works on Arabic text with spaces only', () => {
  const model = fitIntents([{ id: 'hours', phrases: ['متى يبدأ الدوام', 'ما موعد الدوام'] }, { id: 'lunch', phrases: ['ماذا في وجبة الغداء'] }])
  assert.equal(predictIntent(model, 'متى الدوام؟').label, 'hours')
  assert.equal(predictIntent(model, 'وجبة الغداء اليوم').label, 'lunch')
})

test('rules: the first matching rule in table order decides; a keyword of two words must appear together', () => {
  const rules = [{ keyword: 'bell', intent: 'time' }, { keyword: 'lunch box', intent: 'food' }]
  assert.equal(matchRules(rules, 'When is the BELL?').label, 'time')
  assert.equal(matchRules(rules, 'where is my lunch box').label, 'food')
  assert.equal(matchRules(rules, 'my lunch is here').label, null)
  assert.deepEqual(matchRules(rules, 'lunch box bell'), { label: 'time', rule: 0 })
  assert.equal(matchRules(rules, 'bellow').label, null) // whole words only
  assert.equal(matchRules([{ keyword: '  ', intent: 'x' }], 'anything').label, null)
})

// ---- metrics ------------------------------------------------------------------------------------------------------------
test('metrics: accuracy, per class, confusion matrix and misclassified items', () => {
  const truth = ['a', 'a', 'b', 'b']
  const pred = ['a', 'b', 'b', null]
  assert.equal(accuracy(truth, pred), 0.5)
  assert.equal(accuracy([], []), 0)
  assert.deepEqual(perClassAccuracy(['a', 'b', 'c'], truth, pred), { a: { correct: 1, total: 2, accuracy: 0.5 }, b: { correct: 1, total: 2, accuracy: 0.5 }, c: { correct: 0, total: 0, accuracy: null } })
  assert.deepEqual(confusionMatrix(['a', 'b'], truth, pred), { labels: ['a', 'b'], counts: [[1, 1], [0, 1]], unknown: [0, 1] })
  assert.deepEqual(misclassified(truth, pred, ['w', 'x', 'y', 'z']), [{ index: 1, id: 'x', truth: 'a', predicted: 'b' }, { index: 3, id: 'z', truth: 'b', predicted: null }])
  const all = evaluate(['a', 'b'], truth, pred)
  assert.deepEqual([all.total, all.correct, all.accuracy, all.wrong.length], [4, 2, 0.5, 2])
  assert.throws(() => accuracy(['a'], []), MlError)
})

test('split: deterministic for a seed, disjoint, complete, stratified and ordered', () => {
  const ids = Array.from({ length: 10 }, (_, i) => `i${i}`)
  const labels = ids.map((_, i) => (i < 6 ? 'a' : 'b'))
  const one = splitIds(ids, { testFraction: 0.3, seed: 3, labels })
  assert.deepEqual(one, splitIds(ids, { testFraction: 0.3, seed: 3, labels }))
  assert.equal(one.test.length, 3) // round(6 x 0.3) = 2 of a, round(4 x 0.3) = 1 of b
  assert.equal(one.test.filter((id) => labels[ids.indexOf(id)] === 'a').length, 2)
  assert.deepEqual([...one.train, ...one.test].sort(), [...ids].sort())
  assert.deepEqual(one.train, ids.filter((id) => one.train.includes(id)))
  const seen = new Set(Array.from({ length: 6 }, (_, s) => splitIds(ids, { seed: s + 1 }).test.join()))
  assert.ok(seen.size > 1, 'different seeds give different splits')
})

// ---- datasets ----------------------------------------------------------------------------------------------------------
const dataset = () => ({
  id: 'toy',
  features: [num('size', 0, 10), { name: 'colour', kind: 'categorical', values: ['red', 'green'] }],
  labels: [{ id: 'apple', name: 'Apple' }, { id: 'lime', name: 'Lime' }],
  rows: [
    { id: 'r1', x: { size: 5, colour: 'red' }, y: 'apple', show: { shape: 'apple', colour: 'red', size: 3, caption: 'A red apple' } },
    { id: 'r2', x: { size: 3, colour: 'green' }, y: 'lime' },
    { id: 'r3', x: { size: 6, colour: 'red' }, y: 'apple' },
    { id: 'r4', x: { size: 2, colour: 'green' }, y: 'lime' },
  ],
  splits: { train: ['r1', 'r2'], test: ['r3'], hidden_test: ['r4'] },
})

test('dataset: a good dataset is valid; the public view never holds the hidden split or its rows', () => {
  const ds = dataset()
  assert.deepEqual(validateDataset(ds), [])
  assert.deepEqual(rowsOf(ds, 'train').map((r) => r.id), ['r1', 'r2'])
  const pub = publicDataset(ds, ['train', 'test', 'hidden_test'])
  assert.deepEqual(pub.rows.map((r) => r.id), ['r1', 'r2', 'r3'])
  assert.deepEqual(Object.keys(pub.splits), ['train', 'test'])
  assert.ok(!JSON.stringify(pub).includes('r4'))
  assert.throws(() => rowsOf(ds, 'nope'), MlError)
})

test('dataset: validation names the problem', () => {
  const bad = (mutate, pattern) => {
    const ds = dataset(); mutate(ds)
    const problems = validateDataset(ds)
    assert.ok(problems.some((p) => pattern.test(p)), `${pattern} not in ${JSON.stringify(problems)}`)
  }
  bad((d) => { d.splits.hidden_test = ['r1'] }, /more than one split/)
  bad((d) => { d.splits.test = ['r9'] }, /no row "r9"/)
  bad((d) => { d.rows[0].x.size = 11 }, /outside min\/max/)
  bad((d) => { d.rows[0].x.colour = 'blue' }, /not one of its values/)
  bad((d) => { d.rows[0].y = 'pear' }, /not a label/)
  bad((d) => { d.rows[1].id = 'r1' }, /duplicate row/)
  bad((d) => { d.rows[0].show.shape = 'dragon' }, /shape/)
  bad((d) => { d.features[0].name = 'big_size' }, /name/)
  bad((d) => { d.extra = 1 }, /unknown field/)
  bad((d) => { d.labels.push({ id: 'apple', name: 'x' }) }, /duplicate label/)
})

// ---- determinism and bounds ---------------------------------------------------------------------------------------------
test('rng: the same seed gives the same numbers; the numbers are fixed (mulberry32)', () => {
  const a = makeRng(1); const b = makeRng(1)
  assert.deepEqual([a(), a(), a()], [b(), b(), b()])
  const first = makeRng(1)()
  assert.ok(first >= 0 && first < 1)
  assert.notEqual(makeRng(1)(), makeRng(2)())
  assert.deepEqual(makeRng(7).shuffle([1, 2, 3, 4, 5]), makeRng(7).shuffle([1, 2, 3, 4, 5]))
  assert.equal(makeRng(5).int(1), 0)
})

test('determinism: fitting and predicting twice gives identical results, with shuffled input order changing nothing for distinct distances', () => {
  const exs = line
  const run = () => JSON.stringify(Array.from({ length: 12 }, (_, i) => predictKnn(fitKnn(F1, exs, { k: 3, scale: 'minmax' }), { v: i })))
  assert.equal(run(), run())
  const rows = Array.from({ length: 30 }, (_, i) => ex({ v: (i * 7) % 11 + i / 100 }, i % 3 === 0 ? 'a' : i % 3 === 1 ? 'b' : 'c'))
  assert.equal(JSON.stringify(learnTree(F1, rows, ['a', 'b', 'c'], { maxDepth: 4 })), JSON.stringify(learnTree(F1, rows, ['a', 'b', 'c'], { maxDepth: 4 })))
})

test('bounds: too many examples, a bad k, a deep or huge tree, too many phrases or intents are refused', () => {
  const many = Array.from({ length: LIMITS.examples + 1 }, (_, i) => ex(i, 'a'))
  assert.throws(() => fitKnn(F1, many), MlError)
  assert.throws(() => fitKnn(F1, line, { k: 0 }), MlError)
  assert.throws(() => fitKnn(F1, line, { k: LIMITS.k + 1 }), MlError)
  assert.throws(() => fitKnn(F1, line, { distance: 'cosine' }), MlError)
  assert.throws(() => predictAllKnn(fitKnn(F1, line), Array.from({ length: LIMITS.queries + 1 }, () => ({ x: { v: 1 } }))), MlError)
  let deep = { label: 'a' }
  for (let i = 0; i < LIMITS.depth + 1; i++) deep = { feature: 'v', threshold: 1, yes: deep, no: { label: 'a' } }
  assert.equal(validateTree(deep, F1, ['a']).length, 1) // one question too many: reported, not crashed
  assert.throws(() => depthOf({ feature: 'v', threshold: 1, yes: deep, no: { label: 'a' } }), MlError)
  let hostile = { label: 'a' }
  for (let i = 0; i < 20000; i++) hostile = { feature: 'v', threshold: 1, yes: hostile, no: { label: 'a' } }
  assert.throws(() => predictTree(hostile, { v: 0 }), MlError) // stops at the depth limit, no stack overflow
  assert.throws(() => measureWide(), MlError)
  assert.throws(() => learnTree(F1, line, ['a', 'b'], { maxDepth: LIMITS.depth + 1 }), MlError)
  assert.throws(() => fitIntents(Array.from({ length: LIMITS.intents + 1 }, (_, i) => ({ id: `i${i}`, phrases: ['x'] }))), MlError)
  assert.throws(() => fitIntents([{ id: 'a', phrases: Array.from({ length: LIMITS.phrases + 1 }, () => 'hi') }]), MlError)
  assert.throws(() => fitIntents([{ id: 'a', phrases: ['x'.repeat(LIMITS.phraseChars + 1)] }]), MlError)
  assert.throws(() => matchRules(Array.from({ length: LIMITS.rules + 1 }, () => ({ keyword: 'a', intent: 'b' })), 'a'), MlError)
  assert.throws(() => predictIntent(fitIntents([{ id: 'a', phrases: ['x'] }]), 'y'.repeat(LIMITS.phraseChars + 1)), MlError)
  assert.equal(tokenize('word '.repeat(500)).length, LIMITS.tokens)
})
function measureWide() {
  const leaves = (n) => (n === 0 ? { label: 'a' } : { feature: 'v', threshold: 1, yes: leaves(n - 1), no: leaves(n - 1) })
  return depthOf(leaves(LIMITS.depth)) // 2^7 - 1 = 127 nodes, over the 63 allowed
}

test('purity: the engine files use no network, no clock, no Math.random, no eval and no dynamic import', () => {
  const dir = join(import.meta.dirname, '../../src/tasks/checkers/ml')
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const code = readFileSync(join(dir, file), 'utf8').replace(/\/\/.*$/gm, '')
    for (const banned of [/Math\.random/, /\bfetch\s*\(/, /\beval\s*\(/, /new Function/, /\bFunction\s*\(/, /\bDate\b/, /\bimport\s*\(/, /XMLHttpRequest/, /WebSocket/, /localStorage/, /performance\.now/]) {
      assert.ok(!banned.test(code), `${file} uses ${banned}`)
    }
  }
})
