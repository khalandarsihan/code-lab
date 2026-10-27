// Words for what a run did, as { key, values } pairs for i18n (the component calls t(key, values)). Pure: no React.
import { clockText } from '../checkers/auto/env.js'

export const SPEEDS = [1, 2, 4, 8]

/** The name of a variable, sensor or machine in the active language (an environment may give an `ar` name). */
export const labelOf = (item, lang) => (lang === 'ar' && item.ar ? item.ar : item.label ?? item.name)
export const varLabel = (env, name, lang) => labelOf({ name, ...env.vars[name] }, lang)
export const actLabel = (env, name, lang) => labelOf(env.actuators[env.actIndex[name]], lang)
export const unitOf = (env, name) => env.vars[name].unit ?? ''

/** A number for the screen: at most one decimal, no trailing zero. */
export const num = (v) => String(Math.round(v * 10) / 10)

/** What a machine is doing at sample `k`: { on, level, state }. */
export function actAt(env, series, name, k) {
  const i = env.actIndex[name]
  const a = env.actuators[i]
  const raw = series.a[i][Math.min(k, series.a[i].length - 1)]
  if (a.kind === 'choice') return { on: raw !== 0, level: raw === 0 ? 0 : 1, state: a.states[raw] }
  return { on: raw > 0, level: a.kind === 'onoff' ? (raw > 0 ? 1 : 0) : raw / 100, state: raw > 0 ? 'on' : 'off' }
}

/** The values at frame `frame` (from a run's frames) as { v: { name: value }, a: { name: {on, level, state} }, t }. */
export function stateOf(env, frame) {
  const v = Object.fromEntries(env.varNames.map((n, i) => [n, frame.v[i]]))
  const a = {}
  env.actuators.forEach((act, i) => {
    const raw = frame.a[i]
    a[act.name] = act.kind === 'choice' ? { on: raw !== 0, level: raw === 0 ? 0 : 1, state: act.states[raw] } : { on: raw > 0, level: act.kind === 'onoff' ? (raw > 0 ? 1 : 0) : raw / 100, state: raw > 0 ? 'on' : 'off' }
  })
  return { v, a, t: frame.t }
}

/** Moments worth announcing, in time order: events, machines switching, a variable leaving or returning to its safe band. */
export function runEvents(run, lang = 'en') {
  const { env, series } = run
  const out = []
  for (const e of run.events) out.push({ t: e.t, key: 'auto.live.event', values: { label: e.label, time: clockText(env, e.t) } })
  const n = series.t.length
  env.actuators.forEach((a, i) => {
    for (let k = 1; k < n; k++) {
      if (series.a[i][k] === series.a[i][k - 1]) continue
      const t = series.t[k]
      if (a.kind === 'choice') out.push({ t, key: 'auto.live.state', values: { machine: actLabel(env, a.name, lang), state: a.states[series.a[i][k]], time: clockText(env, t) } })
      else if (a.kind === 'level' && series.a[i][k] > 0 && series.a[i][k - 1] > 0) out.push({ t, key: 'auto.live.level', values: { machine: actLabel(env, a.name, lang), level: Math.round(series.a[i][k]), time: clockText(env, t) } })
      else out.push({ t, key: series.a[i][k] > 0 ? 'auto.live.on' : 'auto.live.off', values: { machine: actLabel(env, a.name, lang), time: clockText(env, t) } })
    }
  })
  env.varNames.forEach((name, vi) => {
    const safe = env.vars[name].safe
    if (!safe) return
    let side = 0
    for (let k = 0; k < n; k++) {
      const x = series.v[vi][k]
      const now = x < safe[0] ? -1 : x > safe[1] ? 1 : 0
      if (now !== side) {
        const t = series.t[k]
        out.push({ t, key: now === 0 ? 'auto.live.backIn' : now < 0 ? 'auto.live.below' : 'auto.live.above', values: { thing: varLabel(env, name, lang), limit: now < 0 ? safe[0] : safe[1], unit: unitOf(env, name), time: clockText(env, t) } })
        side = now
      }
    }
  })
  return out.sort((a, b) => a.t - b.t)
}

/** Machines that push `name` up (dir 1) or down (dir -1) at sample k. */
function helpers(env, name, dir, series, k) {
  const out = []
  env.actuators.forEach((a, i) => {
    for (const e of a.effects ?? []) {
      if (e.var !== name) continue
      const raw = series.v[env.varIndex[name]][k]
      const sign = e.toward !== undefined ? Math.sign((typeof e.toward === 'number' ? e.toward : series.v[env.varIndex[e.toward.var]][k]) - raw) : Math.sign(e.perSecond)
      if (sign === dir) { out.push(a.name); break }
    }
  })
  return out
}

/**
 * Plain-language feedback about the run, a few sentences: when a variable first left its safe band and (if a machine could have
 * helped) whether it was off, how much time was spent in the band, flicker, errors.
 */
export function explainRun(run, lang = 'en') {
  const { env, series } = run
  const out = []
  if (run.outcome.end === 'error') out.push({ key: 'auto.explain.error', values: { message: run.outcome.message } })
  for (const name of env.keyVars) {
    const safe = env.vars[name].safe
    const vi = env.varIndex[name]
    const n = run.outcome.end === 'complete' ? env.ticks : run.metrics.ticks
    if (!safe) {
      // no safe band to talk about: say how far the variable went
      let lo = Infinity
      let hi = -Infinity
      for (let k = 0; k < n; k++) { lo = Math.min(lo, series.v[vi][k]); hi = Math.max(hi, series.v[vi][k]) }
      if (n > 0) out.push({ key: 'auto.explain.range', values: { thing: varLabel(env, name, lang), lo: num(lo), hi: num(hi), unit: unitOf(env, name) } })
      continue
    }
    let first = -1
    let inside = 0
    for (let k = 0; k < n; k++) {
      const x = series.v[vi][k]
      if (x >= safe[0] && x <= safe[1]) inside++
      else if (first < 0) first = k
    }
    const thing = varLabel(env, name, lang)
    const unit = unitOf(env, name)
    if (first >= 0) {
      const x = series.v[vi][first]
      const dir = x < safe[0] ? 1 : -1
      const helps = helpers(env, name, dir, series, first)
      const allOff = helps.length > 0 && helps.every((h) => !actAt(env, series, h, first).on)
      const someOn = helps.some((h) => actAt(env, series, h, first).on)
      out.push({
        // a variable that starts outside its safe range did not "drop" or "rise": it started there
        key: first === 0 ? `auto.explain.${x < safe[0] ? 'startsBelow' : 'startsAbove'}` : `auto.explain.${x < safe[0] ? 'below' : 'above'}${allOff ? 'Off' : someOn ? 'On' : ''}`,
        values: { thing, limit: x < safe[0] ? safe[0] : safe[1], unit, time: clockText(env, series.t[first]), machine: helps.length ? actLabel(env, helps[0], lang) : '' },
      })
      out.push({ key: 'auto.explain.share', values: { thing, percent: Math.round((100 * inside) / Math.max(1, n)) } })
    } else out.push({ key: 'auto.explain.stayed', values: { thing } })
  }
  for (const a of env.actuators) {
    const count = run.metrics.switches[a.name]
    if (count >= 30) out.push({ key: 'auto.explain.flicker', values: { machine: actLabel(env, a.name, lang), count } })
  }
  return out
}
