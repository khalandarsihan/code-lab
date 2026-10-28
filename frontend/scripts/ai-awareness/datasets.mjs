// The invented datasets of the course "AI Awareness". Every row is made up by a seeded random generator from class "centres"
// (a mean and a spread per feature), so the files are reproducible and contain no real data, no photos and nothing about real people.
// `npm run build-ai-lessons` writes them into the lessons; `npm run build-ai-lessons -- --check` fails when a committed lesson differs.
import { makeRng } from '../../src/tasks/checkers/ml/index.js'

const round1 = (v) => Math.round(v * 10) / 10
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

/** A number near `mean`, mostly within `sd` (the average of three uniform numbers, scaled; never outside lo..hi). */
function near(rng, mean, sd, lo, hi) {
  const z = ((rng() + rng() + rng()) / 3 - 0.5) * 6 // the average of three uniform numbers has a spread of 1/6, so this is about one standard deviation = 1
  return round1(clamp(mean + z * sd, lo, hi))
}

/**
 * @param spec { id, title, features, classes: [{ id, name, ar, centres: { feature: [mean, sd] }, art: [{ shape, colour }], noun }],
 *               counts: { train, test, hidden } (per class), seed, sizeFrom: { feature, lo, hi }, extras: [row] (hand-made rows put in `test`) }
 */
export function buildFruitLike(spec) {
  const rng = makeRng(spec.seed)
  const rows = []
  const splits = { train: [], test: [], hidden_test: [] }
  const counters = {}
  const prefix = { train: 'p', test: 't', hidden_test: 'h' }
  const make = (cls, split, forced = null) => {
    const n = (counters[`${cls.id}/${split}`] = (counters[`${cls.id}/${split}`] ?? 0) + 1)
    const x = {}
    for (const f of spec.features) {
      if (forced?.x?.[f.name] !== undefined) x[f.name] = forced.x[f.name]
      else {
        const [mean, sd] = cls.centres[f.name]
        x[f.name] = near(rng, mean, sd, f.min, f.max)
      }
    }
    const art = cls.art[(n - 1 + (split === 'train' ? 0 : 1)) % cls.art.length]
    const sf = spec.sizeFrom
    const size = sf ? clamp(Math.round(1 + ((x[sf.feature] - sf.lo) / (sf.hi - sf.lo)) * 4), 1, 5) : 3
    const id = `${prefix[split]}${splits[split].length + 1}`
    const colour = `${art.colour[0].toUpperCase()}${art.colour.slice(1)}`
    const fresh = split === 'train' ? '' : 'New '
    const caption = forced?.caption ?? (fresh ? `New ${art.colour} ${cls.noun} ${n}` : `${colour} ${cls.noun} ${n}`)
    const ar = cls.arNoun ? { caption: forced?.arCaption ?? `${fresh ? 'جديد: ' : ''}${cls.arNoun} ${n}` } : undefined
    rows.push({ id, x, y: cls.id, show: { shape: art.shape, colour: art.colour, size, caption, ...(ar ? { ar } : {}) } })
    splits[split].push(id)
  }
  // interleave the classes so the order of the pool does not give the classes away
  for (let i = 0; i < Math.max(spec.counts.train, spec.counts.test, spec.counts.hidden); i++) {
    for (const cls of spec.classes) {
      if (i < spec.counts.train) make(cls, 'train')
      if (i < spec.counts.test) make(cls, 'test')
      if (i < spec.counts.hidden) make(cls, 'hidden_test')
    }
  }
  for (const extra of spec.extras ?? []) make(spec.classes.find((c) => c.id === extra.y), 'test', extra)
  return {
    id: spec.id,
    title: spec.title,
    features: spec.features,
    labels: spec.classes.map((c) => ({ id: c.id, name: c.name, ...(c.ar ? { ar: { name: c.ar } } : {}) })),
    rows,
    splits,
  }
}

const F = (name, label, min, max, ar, unit) => ({ name, kind: 'numeric', label, min, max, ...(unit ? { unit } : {}), ar: { label: ar } })

export const SHAPES = buildFruitLike({
  id: 'shape-sorter',
  title: 'Shape sorter',
  seed: 11,
  features: [F('roundness', 'Roundness', 0, 10, 'الاستدارة'), F('size', 'Size', 1, 10, 'الحجم')],
  classes: [
    { id: 'circle', name: 'Circle', ar: 'دائرة', noun: 'circle', arNoun: 'دائرة', centres: { roundness: [9, 0.7], size: [5.5, 2.4] }, art: [{ shape: 'circle', colour: 'blue' }, { shape: 'circle', colour: 'orange' }, { shape: 'circle', colour: 'green' }] },
    { id: 'square', name: 'Square', ar: 'مربع', noun: 'square', arNoun: 'مربع', centres: { roundness: [2.5, 0.9], size: [5.5, 2.4] }, art: [{ shape: 'square', colour: 'purple' }, { shape: 'square', colour: 'pink' }, { shape: 'square', colour: 'blue' }] },
  ],
  counts: { train: 6, test: 2, hidden: 6 },
  sizeFrom: { feature: 'size', lo: 1, hi: 10 },
  extras: [
    { y: 'square', x: { roundness: 5.8, size: 4.5 }, caption: 'Rounded green square', arCaption: 'مربع أخضر بزوايا مدوّرة' },
    { y: 'circle', x: { roundness: 6.2, size: 5 }, caption: 'Squashed pink circle', arCaption: 'دائرة وردية مضغوطة' },
  ],
})

export const APPLE_PEAR = buildFruitLike({
  id: 'apple-or-pear',
  title: 'Apples and pears',
  seed: 23,
  features: [F('length', 'Length', 4, 16, 'الطول', 'cm'), F('roundness', 'Roundness', 0, 10, 'الاستدارة')],
  classes: [
    { id: 'apple', name: 'Apple', ar: 'تفاحة', noun: 'apple', arNoun: 'تفاحة', centres: { length: [7.6, 1.2], roundness: [8.4, 0.9] }, art: [{ shape: 'apple', colour: 'red' }, { shape: 'apple', colour: 'green' }, { shape: 'apple', colour: 'red' }] },
    { id: 'pear', name: 'Pear', ar: 'كمثرى', noun: 'pear', arNoun: 'كمثرى', centres: { length: [10.2, 1.5], roundness: [6.0, 1.1] }, art: [{ shape: 'pear', colour: 'green' }, { shape: 'pear', colour: 'yellow' }, { shape: 'pear', colour: 'green' }] },
  ],
  counts: { train: 12, test: 2, hidden: 12 },
  sizeFrom: { feature: 'length', lo: 5, hi: 14 },
  extras: [
    { y: 'apple', x: { length: 10.4, roundness: 6.3 }, caption: 'New long yellow-green apple', arCaption: 'تفاحة طويلة خضراء مصفرّة' },
    { y: 'pear', x: { length: 7.9, roundness: 8.2 }, caption: 'New short round pear', arCaption: 'كمثرى قصيرة مستديرة' },
  ],
})

export const FRUIT3 = buildFruitLike({
  id: 'fruit-basket',
  title: 'Fruit basket',
  seed: 37,
  features: [F('length', 'Length', 2, 24, 'الطول', 'cm'), F('roundness', 'Roundness', 0, 10, 'الاستدارة'), F('redness', 'Redness', 0, 10, 'الاحمرار')],
  classes: [
    { id: 'apple', name: 'Apple', ar: 'تفاحة', noun: 'apple', arNoun: 'تفاحة', centres: { length: [7.4, 1.4], roundness: [8.2, 1.0], redness: [5.4, 1.9] }, art: [{ shape: 'apple', colour: 'red' }, { shape: 'apple', colour: 'green' }, { shape: 'apple', colour: 'red' }] },
    { id: 'banana', name: 'Banana', ar: 'موزة', noun: 'banana', arNoun: 'موزة', centres: { length: [15.5, 3.2], roundness: [3.6, 1.8], redness: [2.6, 1.5] }, art: [{ shape: 'banana', colour: 'yellow' }] },
    { id: 'lime', name: 'Lime', ar: 'ليمونة', noun: 'lime', arNoun: 'ليمونة', centres: { length: [6.0, 1.3], roundness: [8.6, 1.0], redness: [2.6, 1.6] }, art: [{ shape: 'lemon', colour: 'green' }] },
  ],
  counts: { train: 10, test: 2, hidden: 8 },
  sizeFrom: { feature: 'length', lo: 3, hi: 22 },
})

// A tabular dataset for decision trees: "will the break-time cricket game be played?" Labelled by a simple rule, so a tree can find it.
// Stay inside if it is raining, or the wind is strong, or the pitch is wet. The temperature has no effect (an irrelevant feature).
export function buildCricket() {
  const rng = makeRng(53)
  const rows = []
  const splits = { train: [], hidden_test: [] }
  // how many days of each kind each split gets, so a split is never lopsided by bad luck
  const quota = { train: { play: 16, stay: 20 }, hidden_test: { play: 8, stay: 8 } }
  const day = () => {
    const wind = Math.round(rng() ** 1.15 * 30)
    const rain = rng() < 0.28 ? 'rain' : 'dry'
    const pitch = rng() < 0.3 ? 'wet' : 'dry'
    const temperature = Math.round(16 + rng() * 22)
    return { wind, rain, pitch, temperature, y: rain === 'rain' || wind > 20 || pitch === 'wet' ? 'stay' : 'play' }
  }
  for (const split of ['train', 'hidden_test']) {
    const left = { ...quota[split] }
    const pending = []
    if (split === 'train') {
      // two days right at the wind limit (20 is fine, 21 is not), so the best cut for the wind question is easy to find
      pending.push({ x: { wind: 20, rain: 'dry', pitch: 'dry', temperature: 27 }, y: 'play' }, { x: { wind: 21, rain: 'dry', pitch: 'dry', temperature: 24 }, y: 'stay' })
      left.play--
      left.stay--
    }
    while (left.play > 0 || left.stay > 0) {
      const { y, ...x } = day()
      if (left[y] <= 0) continue
      left[y]--
      pending.push({ x, y })
    }
    // mix the forced days into the order so the table does not start with them
    const mixed = split === 'train' ? [...pending.slice(2), ...pending.slice(0, 2)] : pending
    makeRng(7 + split.length).shuffle(mixed).forEach(({ x, y }, i) => {
      const k = i + 1
      const id = `${split === 'train' ? 'd' : 'h'}${k}`
      rows.push({ id, x, y, show: { caption: `${split === 'train' ? 'Day' : 'New day'} ${k}`, ar: { caption: `${split === 'train' ? 'يوم' : 'يوم جديد'} ${k}` } } })
      splits[split].push(id)
    })
  }
  return {
    id: 'break-cricket',
    title: 'Break-time cricket',
    features: [
      { name: 'wind', kind: 'numeric', label: 'Wind', unit: 'km/h', min: 0, max: 30, ar: { label: 'الرياح' } },
      { name: 'rain', kind: 'categorical', label: 'Rain', values: ['dry', 'rain'], ar: { label: 'المطر' } },
      { name: 'pitch', kind: 'categorical', label: 'Pitch', values: ['dry', 'wet'], ar: { label: 'أرض الملعب' } },
      { name: 'temperature', kind: 'numeric', label: 'Temperature', unit: '°C', min: 10, max: 40, ar: { label: 'الحرارة' } },
    ],
    labels: [{ id: 'play', name: 'Play', ar: { name: 'نلعب' } }, { id: 'stay', name: 'Stay inside', ar: { name: 'نبقى في الداخل' } }],
    rows,
    splits,
  }
}
export const CRICKET = buildCricket()

// The same three fruits, a fresh set of rows, for a tree to learn from (training rows and hidden rows only).
export const FRUIT_TREE = (() => {
  const ds = buildFruitLike({
    id: 'fruit-tree',
    title: 'Fruit for a tree',
    seed: 71,
    features: FRUIT3.features,
    classes: [
      { id: 'apple', name: 'Apple', ar: 'تفاحة', noun: 'apple', arNoun: 'تفاحة', centres: { length: [7.9, 1.2], roundness: [8.4, 0.9], redness: [6.6, 1.5] }, art: [{ shape: 'apple', colour: 'red' }, { shape: 'apple', colour: 'green' }] },
      { id: 'banana', name: 'Banana', ar: 'موزة', noun: 'banana', arNoun: 'موزة', centres: { length: [16.5, 2.6], roundness: [3.0, 1.4], redness: [2.0, 1.2] }, art: [{ shape: 'banana', colour: 'yellow' }] },
      { id: 'lime', name: 'Lime', ar: 'ليمونة', noun: 'lime', arNoun: 'ليمونة', centres: { length: [5.4, 1.0], roundness: [8.8, 0.8], redness: [2.0, 1.2] }, art: [{ shape: 'lemon', colour: 'green' }] },
    ],
    counts: { train: 10, test: 0, hidden: 8 },
    sizeFrom: { feature: 'length', lo: 3, hi: 22 },
  })
  delete ds.splits.test
  return ds
})()
