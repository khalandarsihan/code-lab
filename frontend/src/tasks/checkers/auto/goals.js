// Goal rules for an automation run: numbers measured on the whole run (the series every tick records) compared with a limit.
// Each rule is an object { rule, id?, ... }. judgeGoal(goal, run) -> { ok, actual, slack, detail? }:
//   ok      the rule holds
//   actual  what was measured (a number, or null)
//   slack   how far inside the limit the run is, as a fraction (1 = a long way, 0 = exactly on the limit; used to refuse fragile tasks)
//
//   inRange        { var, min, max, atLeast, from?, to? }      at least `atLeast` percent of the ticks (between hours from and to, if given) have min <= var <= max
//   maxValue       { var, atMost }       the highest value of var stays at or below the limit          minValue   { var, atLeast }
//   maxOvershoot   { var, above, atMost }   how far var rises above `above` (never more than atMost)
//   endsInRange    { var, min, max }     the value when the scenario is over
//   maxStarts      { actuator, atMost }  how many times the machine is switched from off to on            ("the pump runs fewer than 6 times")
//   maxSwitches    { actuator, atMost }  how many times its command changes at all (actuator "*" = all machines together; flicker costs here)
//   maxResource    { resource, atMost }  total water / energy / ... used
//   never          { when: [cond, ...], maxSeconds? }   the conditions are never all true together (for more than maxSeconds in all)
//                    cond: { actuator, is: "on" | "off" | state }  or  { var, op, value }  (op is < <= > >= == !=)
//   respondsWithin { event, actuator, is, seconds }     after every occurrence of the scheduled event the machine is in that state within `seconds`
import { hourOf } from './env.js'

export const GOAL_RULES = ['inRange', 'maxValue', 'minValue', 'maxOvershoot', 'endsInRange', 'maxStarts', 'maxSwitches', 'maxResource', 'never', 'respondsWithin']
export const OPS = ['<', '<=', '>', '>=', '==', '!=']
const round = (v, d = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v)
const cmp = (a, op, b) => (op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : op === '>=' ? a >= b : op === '==' ? a === b : a !== b)

const varSeries = (run, name) => run.series.v[run.env.varIndex[name]]
const actState = (run, name, index) => {
  const a = run.env.actuators[run.env.actIndex[name]]
  return a.kind === 'choice' ? a.states[run.series.a[run.env.actIndex[name]][index]] : run.series.a[run.env.actIndex[name]][index] > 0 ? 'on' : 'off'
}
/** The ticks that count: all of them, or only those between two hours of the day. */
function* sampleIndices(run, from, to) {
  const n = run.outcome.end === 'complete' ? run.env.ticks : run.metrics.ticks // the final sample (after the last tick) is not a tick
  for (let k = 0; k < n; k++) {
    if (from === undefined && to === undefined) { yield k; continue }
    const h = hourOf(run.env, run.series.t[k])
    if (from <= to ? h >= from && h < to : h >= from || h < to) yield k
  }
}

export function condHolds(run, cond, k) {
  if (cond.actuator !== undefined) return actState(run, cond.actuator, k) === cond.is
  return cmp(varSeries(run, cond.var)[k], cond.op, cond.value)
}

/** The seconds in which all the conditions hold together. */
export function violationSeconds(run, conds, from, to) {
  let count = 0
  for (const k of sampleIndices(run, from, to)) if (conds.every((c) => condHolds(run, c, k))) count++
  return count * run.env.dt
}

export function judgeGoal(goal, run) {
  const ran = run.outcome.end === 'complete'
  const env = run.env
  const dt = env.dt
  const v = goal.var ? varSeries(run, goal.var) : null
  const limit = (actual, max) => ({ ok: ran && actual <= max, actual: round(actual), slack: max === 0 ? (actual === 0 ? 1 : -1) : (max - actual) / Math.abs(max) })
  switch (goal.rule) {
    case 'inRange': {
      let total = 0
      let inside = 0
      for (const k of sampleIndices(run, goal.from, goal.to)) {
        total++
        if (v[k] >= goal.min && v[k] <= goal.max) inside++
      }
      const pct = total ? (100 * inside) / total : 0
      return { ok: ran && pct >= goal.atLeast, actual: round(pct, 1), slack: (pct - goal.atLeast) / 100 }
    }
    case 'maxValue': {
      let top = -Infinity
      for (const k of sampleIndices(run)) top = Math.max(top, v[k])
      return { ok: ran && top <= goal.atMost, actual: round(top), slack: (goal.atMost - top) / Math.max(1, Math.abs(goal.atMost)) }
    }
    case 'minValue': {
      let low = Infinity
      for (const k of sampleIndices(run)) low = Math.min(low, v[k])
      return { ok: ran && low >= goal.atLeast, actual: round(low), slack: (low - goal.atLeast) / Math.max(1, Math.abs(goal.atLeast)) }
    }
    case 'maxOvershoot': {
      let top = -Infinity
      for (const k of sampleIndices(run)) top = Math.max(top, v[k])
      const over = Math.max(0, top - goal.above)
      return { ok: ran && over <= goal.atMost, actual: round(over), slack: (goal.atMost - over) / Math.max(1, Math.abs(goal.atMost)) }
    }
    case 'endsInRange': {
      const last = v[v.length - 1]
      return { ok: ran && last >= goal.min && last <= goal.max, actual: round(last), slack: Math.min(last - goal.min, goal.max - last) / Math.max(1, goal.max - goal.min) }
    }
    case 'maxStarts': return limitCount(run, ran, goal, 'starts')
    case 'maxSwitches': return limitCount(run, ran, goal, 'switches')
    case 'maxResource': {
      const used = run.metrics.resources[goal.resource] ?? 0
      return limit(used, goal.atMost)
    }
    case 'never': {
      const secs = violationSeconds(run, goal.when)
      const allowed = goal.maxSeconds ?? 0
      return { ok: ran && secs <= allowed, actual: round(secs), slack: allowed === 0 ? (secs === 0 ? 1 : -1) : (allowed - secs) / allowed }
    }
    case 'respondsWithin': {
      const occurrences = run.events.filter((e) => e.id === goal.event)
      if (occurrences.length === 0) return { ok: false, actual: null, slack: -1, detail: 'no-event' }
      let worst = 0
      for (const e of occurrences) {
        let delay = null
        for (let k = e.tick; k < run.series.t.length; k++) {
          if (actState(run, goal.actuator, k) === goal.is) { delay = run.series.t[k] - e.t; break }
        }
        if (delay === null) return { ok: false, actual: null, slack: -1, detail: 'never' }
        worst = Math.max(worst, delay)
      }
      return { ok: ran && worst <= goal.seconds + 1e-9, actual: round(worst), slack: goal.seconds === 0 ? 1 : (goal.seconds - worst) / goal.seconds }
    }
    default: return { ok: false, actual: null, slack: -1 }
  }
  function limitCount(r, didRun, g, key) {
    const table = r.metrics[key]
    const count = g.actuator === '*' ? Object.values(table).reduce((x, y) => x + y, 0) : table[g.actuator] ?? 0
    return { ok: didRun && count <= g.atMost, actual: count, slack: (g.atMost - count) / Math.max(1, g.atMost) }
  }
  void dt
}

/** Problems with the shape of one goal (names against the environment). */
export function validateGoal(goal, env, where) {
  const problems = []
  const bad = (m) => problems.push(`${where}: ${m}`)
  const isNum = (x) => typeof x === 'number' && Number.isFinite(x)
  const varOk = (name) => Object.hasOwn(env.vars, name)
  const actOk = (name) => env.actuators.some((a) => a.name === name)
  if (!goal || typeof goal !== 'object' || !GOAL_RULES.includes(goal.rule)) return [`${where}: rule must be one of ${GOAL_RULES.join(', ')}`]
  if (goal.id !== undefined && !/^[a-z][a-z0-9_]{0,29}$/.test(goal.id)) bad('id is small letters, digits and _')
  const needVar = () => { if (!varOk(goal.var)) bad(`var "${goal.var}" is not a variable of the environment`) }
  switch (goal.rule) {
    case 'inRange':
      needVar()
      if (!isNum(goal.min) || !isNum(goal.max) || goal.min >= goal.max) bad('min and max must be numbers with min < max')
      if (!isNum(goal.atLeast) || goal.atLeast <= 0 || goal.atLeast > 100) bad('atLeast is a percentage from 1 to 100')
      for (const k of ['from', 'to']) if (goal[k] !== undefined && !(isNum(goal[k]) && goal[k] >= 0 && goal[k] <= 24)) bad(`${k} is an hour from 0 to 24`)
      break
    case 'maxValue': needVar(); if (!isNum(goal.atMost)) bad('atMost must be a number'); break
    case 'minValue': needVar(); if (!isNum(goal.atLeast)) bad('atLeast must be a number'); break
    case 'maxOvershoot': needVar(); if (!isNum(goal.above) || !isNum(goal.atMost) || goal.atMost < 0) bad('above and atMost must be numbers'); break
    case 'endsInRange': needVar(); if (!isNum(goal.min) || !isNum(goal.max) || goal.min >= goal.max) bad('min and max must be numbers with min < max'); break
    case 'maxStarts': case 'maxSwitches':
      if (!(goal.actuator === '*' && goal.rule === 'maxSwitches') && !actOk(goal.actuator)) bad(`actuator "${goal.actuator}" is not a machine of the environment`)
      if (!Number.isInteger(goal.atMost) || goal.atMost < 0) bad('atMost must be a whole number')
      break
    case 'maxResource':
      if (!env.resourceNames.includes(goal.resource)) bad(`resource "${goal.resource}" is not used by any machine (${env.resourceNames.join(', ') || 'none'})`)
      if (!isNum(goal.atMost) || goal.atMost < 0) bad('atMost must be 0 or more')
      break
    case 'never':
      if (!Array.isArray(goal.when) || goal.when.length === 0 || goal.when.length > 4) bad('when needs 1 to 4 conditions')
      else {
        for (const c of goal.when) {
          if (c?.actuator !== undefined) {
            const a = env.actuators.find((x) => x.name === c.actuator)
            if (!a) bad(`condition: no machine "${c.actuator}"`)
            else if (!(a.kind === 'choice' ? a.states.includes(c.is) : c.is === 'on' || c.is === 'off')) bad(`condition: "${c.actuator}" cannot be "${c.is}"`)
          } else if (!(varOk(c?.var) && OPS.includes(c.op) && isNum(c.value))) bad('condition: needs { var, op, value } or { actuator, is }')
        }
      }
      if (goal.maxSeconds !== undefined && !(isNum(goal.maxSeconds) && goal.maxSeconds >= 0)) bad('maxSeconds must be 0 or more')
      break
    case 'respondsWithin': {
      const events = env.occurrences ?? []
      if (!events.some((e) => e.id === goal.event)) bad(`event "${goal.event}" is not in the schedule`)
      const a = env.actuators.find((x) => x.name === goal.actuator)
      if (!a) bad(`no machine "${goal.actuator}"`)
      else if (!(a.kind === 'choice' ? a.states.includes(goal.is) : goal.is === 'on' || goal.is === 'off')) bad(`"${goal.actuator}" cannot be "${goal.is}"`)
      if (!isNum(goal.seconds) || goal.seconds < 0) bad('seconds must be 0 or more')
      break
    }
    default: break
  }
  return problems
}
