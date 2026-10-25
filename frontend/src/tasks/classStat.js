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
