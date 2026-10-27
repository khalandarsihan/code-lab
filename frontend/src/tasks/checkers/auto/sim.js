// The simulation: one environment, advanced one control tick at a time. Deterministic: no clock, no Math.random (the arrivals
// and the sensor noise come from rng.js, which depends only on the seed). Explicit Euler with the tick `dt` of the environment:
//
//   s(k+1) = clamp( s(k) + sum of the changes worked out from s(k) and the actuators' commands )     then the "set" dynamics
//   (cycle, daylight, sum) are worked out for the new time and replace their variables.
//
// Hand calculation: a heater with perSecond 0.02, dt = 30 and the heater on adds 0.02 * 30 = 0.6 degrees in one tick.
import { hourOf, normalizeEnv } from './env.js'
import { noise, unit } from './rng.js'

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const SET_KINDS = ['cycle', 'daylight', 'sum']

export function createSim(envInput, extraEvents = []) {
  const env = envInput.occurrences ? envInput : normalizeEnv(envInput, extraEvents)
  const { dt } = env
  const nv = env.varNames.length
  const na = env.actuators.length
  const s = {
    tick: 0,
    t: 0,
    v: Float64Array.from(env.varNames.map((n) => env.vars[n].init)),
    a: Float64Array.from(env.actuators.map((a) => (a.kind === 'choice' ? Math.max(0, a.states.indexOf(a.init ?? a.states[0])) : a.init ?? 0))),
    prevA: null,
    switches: new Float64Array(na),
    starts: new Float64Array(na),
    resources: Object.fromEntries(env.resourceNames.map((r) => [r, 0])),
    acc: new Float64Array(env.dynamics.length),
    nextEvent: 0,
    active: [], // events with a duration that are running: { until, rate?, after?, restore? }
    fired: [], // { id, label, n, at, t, tick }
  }
  s.prevA = Float64Array.from(s.a)

  const level01 = (i) => {
    const a = env.actuators[i]
    return a.kind === 'onoff' ? (s.a[i] > 0 ? 1 : 0) : a.kind === 'level' ? s.a[i] / 100 : 1
  }
  /** Is the actuator "on" (onoff / level above 0), or in the named state (a choice)? */
  const isState = (i, state) => {
    const a = env.actuators[i]
    if (a.kind === 'choice') return a.states[s.a[i]] === state
    return state === 'on' ? s.a[i] > 0 : state === 'off' ? s.a[i] === 0 : false
  }
  const effectScale = (i, effect) => {
    const a = env.actuators[i]
    if (a.kind === 'choice') return effect.when !== undefined && isState(i, effect.when) ? 1 : 0
    if (effect.when !== undefined && !isState(i, effect.when)) return 0
    return level01(i)
  }
  const scaleOf = (d) => (d.scaleBy === undefined ? 1 : s.v[env.varIndex[d.scaleBy]] / (d.scaleRef ?? 1))
  const targetOf = (toward) => (typeof toward === 'number' ? toward : s.v[env.varIndex[toward.var]])
  const setVar = (name, value) => {
    const i = env.varIndex[name]
    const def = env.vars[name]
    s.v[i] = clamp(value, def.min, def.max)
  }

  /** The "set" dynamics (cycle, daylight, sum), for the current time and the current commands. */
  function applySetDynamics() {
    const hour = hourOf(env, s.t)
    for (const d of env.dynamics) {
      if (!SET_KINDS.includes(d.kind)) continue
      if (d.kind === 'cycle') setVar(d.var, d.mean + d.amplitude * Math.cos((2 * Math.PI * (hour - d.peakHour)) / 24))
      else if (d.kind === 'daylight') {
        let level = hour >= d.sunrise && hour <= d.sunset ? d.peak * Math.sin((Math.PI * (hour - d.sunrise)) / (d.sunset - d.sunrise)) : 0
        if (d.dimBy !== undefined) level *= 1 - s.v[env.varIndex[d.dimBy]] / 100
        setVar(d.var, level)
      } else {
        let total = 0
        for (const p of d.parts) total += (p.gain ?? 1) * (p.var !== undefined ? s.v[env.varIndex[p.var]] : level01(env.actIndex[p.actuator]))
        setVar(d.var, total)
      }
    }
  }
  applySetDynamics()

  /** Applies the events that are due at the start of this tick (and ends the ones whose duration is over). Returns their labels. */
  function fireEvents() {
    const labels = []
    for (let i = s.active.length - 1; i >= 0; i--) {
      const e = s.active[i]
      if (s.t >= e.until - 1e-9) {
        if (e.after) for (const [name, v] of Object.entries(e.after)) setVar(name, v)
        else if (e.restore) for (const [name, v] of Object.entries(e.restore)) setVar(name, v)
        s.active.splice(i, 1)
      }
    }
    while (s.nextEvent < env.occurrences.length && env.occurrences[s.nextEvent].at <= s.t + 1e-9) {
      const e = env.occurrences[s.nextEvent++]
      const restore = {}
      if (e.add) for (const [name, v] of Object.entries(e.add)) setVar(name, s.v[env.varIndex[name]] + v)
      if (e.set) for (const [name, v] of Object.entries(e.set)) { restore[name] = s.v[env.varIndex[name]]; setVar(name, v) }
      if (e.duration && (e.rate || e.set)) s.active.push({ until: e.at + e.duration, rate: e.rate, after: e.after, restore: e.set && !e.after ? restore : null })
      s.fired.push({ id: e.id, label: e.label, n: e.n, at: e.at, t: s.t, tick: s.tick })
      labels.push(e.label)
    }
    return labels
  }

  /** A sensor's reading now: the variable, plus seeded noise, rounded; a yes/no sensor says whether it is above its threshold. */
  function read(name) {
    const i = env.sensorIndex[name]
    if (i === undefined) return undefined
    const sensor = env.sensors[i]
    let x = s.v[env.varIndex[sensor.var]]
    if (sensor.noise) x += sensor.noise * noise(env.seed, i + 1, s.tick)
    if (sensor.bool) return x > (sensor.threshold ?? 0.5)
    if (sensor.round) x = Number((Math.round(x / sensor.round) * sensor.round).toFixed(6))
    return x
  }

  /** A sensor's reading without the noise and without rounding (for the pictures). */
  const peek = (name) => s.v[env.varIndex[env.sensors[env.sensorIndex[name]].var]]

  function setActuator(name, value) {
    const i = env.actIndex[name]
    s.a[i] = value
  }

  /** One tick of physics, using the commands in `s.a`. Moves the clock forward by dt. */
  function step() {
    const delta = new Float64Array(nv)
    // what the actuators do
    env.actuators.forEach((a, i) => {
      for (const e of a.effects ?? []) {
        const scale = effectScale(i, e)
        if (scale === 0) continue
        const target = e.var
        const vi = env.varIndex[target]
        if (e.needs !== undefined && !(s.v[env.varIndex[e.needs]] > 0)) continue
        if (e.toward !== undefined) delta[vi] += (targetOf(e.toward) - s.v[vi]) * Math.min(1, e.rate * dt * scale)
        else delta[vi] += e.perSecond * dt * scale
      }
      for (const [r, amount] of Object.entries(a.cost ?? {})) s.resources[r] += amount * level01(i) * dt
    })
    // what happens on its own
    env.dynamics.forEach((d, di) => {
      if (SET_KINDS.includes(d.kind)) return
      const vi = env.varIndex[d.var]
      if (d.kind === 'rate') delta[vi] += d.perSecond * scaleOf(d) * dt
      else if (d.kind === 'drift') delta[vi] += (targetOf(d.toward) - s.v[vi]) * Math.min(1, d.rate * scaleOf(d) * dt)
      else if (d.kind === 'arrivals') {
        const p = Math.max(0, d.perSecond * scaleOf(d) * dt)
        delta[vi] += Math.floor(p) + (unit(env.seed, 1000 + di, s.tick) < p - Math.floor(p) ? 1 : 0)
      } else if (d.kind === 'drain') {
        const on = isState(env.actIndex[d.whenActuator.name], d.whenActuator.state ?? 'on')
        if (on) {
          s.acc[di] += d.perSecond * dt
          const take = Math.min(Math.floor(s.acc[di] + 1e-9), s.v[vi])
          delta[vi] -= take
          s.acc[di] = s.v[vi] > take ? s.acc[di] - take : 0
        } else s.acc[di] = 0
      }
    })
    // events that last a while
    for (const e of s.active) if (e.rate) for (const [name, v] of Object.entries(e.rate)) delta[env.varIndex[name]] += v * dt
    // bookkeeping for the metrics
    for (let i = 0; i < na; i++) {
      if (s.a[i] !== s.prevA[i]) {
        s.switches[i]++
        if (s.prevA[i] === 0 && s.a[i] !== 0) s.starts[i]++ // off -> on (a choice counts as "off" in its first state)
        s.prevA[i] = s.a[i]
      }
    }
    for (let i = 0; i < nv; i++) {
      const def = env.vars[env.varNames[i]]
      s.v[i] = clamp(s.v[i] + delta[i], def.min, def.max)
    }
    s.tick++
    s.t = s.tick * dt
    applySetDynamics()
  }

  return { env, s, read, peek, setActuator, step, fireEvents, isState, level01 }
}
