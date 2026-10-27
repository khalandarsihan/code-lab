// The "how is my class doing" numbers, the same rules as codelab/leaderboard.py (a test checks both give the same answers).
// Only numbers: a rank, a percentage and the class best. Never a name. Needs at least MIN_CLASS_RESULTS results, yours included.
export const MIN_CLASS_RESULTS = 3

const good = (v) => Number.isInteger(v) && v > 0

/** `mine` is this student's best (smaller is better) or null; `others` the other students' bests in the class. */
export function classStat(mine, others) {
  const rest = others.filter(good)
  if (!good(mine)) return { mine: null, shown: false, outOf: rest.length }
  const everyone = [mine, ...rest]
  if (everyone.length < MIN_CLASS_RESULTS) return { mine, shown: false, outOf: everyone.length }
  const better = rest.filter((v) => v < mine).length
  const worse = rest.filter((v) => v > mine).length
  return { mine, shown: true, outOf: everyone.length, best: Math.min(...everyone), rank: 1 + better, percentile: Math.round((100 * worse) / rest.length) }
}

const goodNumber = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0
const two = (v) => Math.round(v * 100) / 100

/** The same for a challenge, whose score is a decimal (a time) and where bigger can be better. Mirrors `challenge_stat` in codelab/leaderboard.py. */
export function challengeStat(mine, others, lowerIsBetter = true) {
  const rest = others.filter(goodNumber).map(two)
  if (!goodNumber(mine)) return { mine: null, shown: false, outOf: rest.length }
  const me = two(mine)
  const everyone = [me, ...rest]
  if (everyone.length < MIN_CLASS_RESULTS) return { mine: me, shown: false, outOf: everyone.length }
  const beats = lowerIsBetter ? (a, b) => a < b : (a, b) => a > b
  const better = rest.filter((v) => beats(v, me)).length
  const worse = rest.filter((v) => beats(me, v)).length
  return { mine: me, shown: true, outOf: everyone.length, best: lowerIsBetter ? Math.min(...everyone) : Math.max(...everyone), rank: 1 + better, percentile: Math.round((100 * worse) / rest.length) }
}
