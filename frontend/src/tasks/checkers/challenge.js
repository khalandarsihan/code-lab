// Challenges: a task that asks the student to IMPROVE a program against a measure (fewest steps, fastest lap, no bumps...).
// A task gets a `challenge` field next to its goal rules:
//
//   "challenge": { "metric": "time", "better": "lower", "tiers": { "bronze": 30, "silver": 22, "gold": 18 } }
//
// Bronze is the pass mark: a program that meets every goal rule but misses the Bronze threshold does not pass. Bronze, Silver and
// Gold give 1, 2 and 3 stars. The tiers are kept on the server: a student's page is given the metric (and which way is better),
// and only after passing the thresholds too, so there is something to aim at.
import { isObject, onlyKeys } from './util.js'

export const TIERS = ['bronze', 'silver', 'gold']

/** What can be measured, per task type: name -> the unit shown after the number (for the text). Always a number above zero (a class
 * leaderboard compares them), so "number of bumps" and similar measures that can be 0 are goal rules, not challenge scores. */
export const METRICS = {
  robot_grid: { steps: 'steps', blocks: 'blocks' },
  robot_nav: { time: 's', blocks: 'blocks', distance: 'cm' },
  robot_sumo: { totalTime: 's', blocks: 'blocks' },
  ml_classify: { accuracy: '%', examples: 'examples' },
  ml_tree: { accuracy: '%', nodes: 'nodes' },
}

/** Problems with a `challenge` field (empty = fine). */
export function validateChallenge(challenge, type, where = 'spec.challenge') {
  const problems = []
  if (!isObject(challenge)) return [`${where} must be an object`]
  onlyKeys(challenge, ['metric', 'better', 'tiers'], where, problems)
  const metrics = Object.keys(METRICS[type] ?? {})
  if (!metrics.includes(challenge.metric)) problems.push(`${where}.metric must be one of ${metrics.join(', ')}`)
  const better = challenge.better ?? 'lower'
  if (!['lower', 'higher'].includes(better)) problems.push(`${where}.better must be "lower" or "higher"`)
  const t = challenge.tiers
  if (!isObject(t)) problems.push(`${where}.tiers must be { bronze, silver, gold }`)
  else {
    onlyKeys(t, TIERS, `${where}.tiers`, problems)
    const values = TIERS.map((k) => t[k])
    if (!values.every((v) => typeof v === 'number' && Number.isFinite(v))) problems.push(`${where}.tiers needs a number for bronze, silver and gold`)
    else {
      const sign = better === 'lower' ? 1 : -1
      if (!(sign * values[0] > sign * values[1] && sign * values[1] > sign * values[2])) problems.push(`${where}.tiers must get harder from bronze to silver to gold (${better === 'lower' ? 'smaller' : 'bigger'} numbers)`)
    }
  }
  return problems
}

/** Stars (0 to 3) for a measured value. */
export function starsFor(challenge, value) {
  if (!challenge || typeof value !== 'number' || !Number.isFinite(value)) return 0
  const lower = (challenge.better ?? 'lower') === 'lower'
  return TIERS.filter((k) => (lower ? value <= challenge.tiers[k] : value >= challenge.tiers[k])).length
}

/** How far inside the Gold threshold a value is, as a fraction of the threshold (negative when it misses it). */
export const goldSlack = (challenge, value) => {
  const g = challenge.tiers.gold
  return ((challenge.better ?? 'lower') === 'lower' ? g - value : value - g) / Math.abs(g || 1)
}

/**
 * What a check says about a challenge: { metric, better, value, stars } and, once every goal rule is met, the thresholds too
 * (so the student knows what to aim for). `value` is the measured number (rounded to 2 places).
 */
export function challengeDetails(challenge, value, rulesMet) {
  const rounded = Math.round(value * 100) / 100
  const out = { metric: challenge.metric, better: challenge.better ?? 'lower', value: rounded, stars: rulesMet ? starsFor(challenge, rounded) : 0 }
  if (rulesMet) out.tiers = { ...challenge.tiers }
  return out
}

/** The part of a challenge a student's page may have: what is measured and which way is better. */
export const publicChallenge = (challenge) => (challenge ? { metric: challenge.metric, better: challenge.better ?? 'lower' } : undefined)

/**
 * Authoring check for a task with a challenge: the canonical solution must reach GOLD, so every tier can be earned, with a little room
 * to spare when the measure is a decimal (a task whose gold needs exactly the reference result to the last decimal is fragile).
 * `details` is what `check(spec, solution)` returned.
 */
export function challengeProblems(challenge, details, whole = false) {
  const c = details?.challenge
  if (!c) return ['the challenge could not be measured']
  const problems = []
  if (c.stars < 3) problems.push(`the canonical solution only earns ${c.stars} star${c.stars === 1 ? '' : 's'} (${c.metric} ${c.value}): every tier must be reachable, so Gold needs to be ${challenge.better === 'higher' ? 'at most' : 'at least'} as easy as the reference result`)
  else if (!whole && goldSlack(challenge, c.value) < 0.02) problems.push(`the canonical solution only just earns Gold (${c.metric} ${c.value} against ${challenge.tiers.gold}): leave at least 2% room so the result is not borderline`)
  return problems
}
