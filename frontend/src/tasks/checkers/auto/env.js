// The machine a control program runs on: an "environment" described in JSON. It holds the state variables (temperature, soil
// moisture, light, a tank level, a count of cars ...) with their units and ranges, how they change on their own every tick
// ("dynamics"), the sensors that read them, the actuators (heater, fan, pump, lamp, valve, traffic lights, door motor, buzzer)
// and what those do to the variables, and a schedule of events (rain at 10:00, the door opens at 40 s ...).
//
//   env = { id?, title?, scene?, dt, duration, start?, seed?, vars, sensors, actuators, dynamics?, events?, resources?, keyVars? }
//
//   dt, duration   seconds per control tick and seconds simulated in all (at most MAX_TICKS ticks)
//   start          seconds after midnight at tick 0 (so a day/night cycle can start at 06:00)
//   vars           { name: { unit?, min, max, init, safe?: [lo, hi], int?, label?, ar? } }       safe: the range that is shaded in the graph
//   sensors        [{ name, var, noise?, round?, bool?, threshold?, label?, ar? }]                   reading = var (+ seeded noise), rounded; bool: var > threshold
//   actuators      [{ name, kind: "onoff" | "level" | "choice", states?, init?, effects?, cost?, label?, ar? }]
//     effects      [{ var, perSecond, when?, needs? }]  add perSecond (at full level) to var while the actuator is on / at that state
//                  [{ var, toward, rate, when? }]       drift var towards a number (or { var }) by rate (a fraction per second)
//     cost         { resource: units per second at full level }                                     (water, energy ...)
//   dynamics       [{ id?, kind, ... }] applied every tick, in order:
//     cycle        { var, mean, amplitude, peakHour }                           var = mean + amplitude * cos(2 pi (hour - peakHour) / 24)
//     daylight     { var, sunrise, sunset, peak, dimBy? }                      a half sine between sunrise and sunset, 0 at night; dimBy: a cloud variable (0-100)
//     sum          { var, parts: [{ var | actuator, gain? }] }                  var = sum of gain * part (an actuator counts as 0..1)
//     rate         { var, perSecond, scaleBy?, scaleRef? }                      evaporation, leakage, filling ...
//     drift        { var, toward, rate, scaleBy?, scaleRef? }                   cooling towards the outside temperature ...
//     arrivals     { var, perSecond, scaleBy?, scaleRef? }                      cars arriving (whole cars, from the seeded generator)
//     drain        { var, perSecond, whenActuator: { name, state? } }           cars leaving while a light is green
//   events         [{ id?, at, label?, add?, set?, duration?, after?, rate?, repeatEvery? }]     the scenario schedule
//
// Pure data and arithmetic: this folder is copied into the marker image as well.
export const MAX_TICKS = 20_000
export const MAX_DURATION = 7 * 86_400
export const KINDS = ['onoff', 'level', 'choice']
export const DYNAMICS = ['cycle', 'daylight', 'sum', 'rate', 'drift', 'arrivals', 'drain']
export const SCENES = ['greenhouse', 'junction', 'door', 'alarm']
const THING = /^[a-z][a-z0-9_]{0,29}$/
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const num = (v) => typeof v === 'number' && Number.isFinite(v)
const clone = (v) => JSON.parse(JSON.stringify(v))

export class EnvError extends Error {}

/** Problems with an environment (an empty list = fine). */
export function validateEnv(env) {
  const problems = []
  const bad = (m) => problems.push(m)
  if (!isObj(env)) return ['the environment must be an object']
  if (!num(env.dt) || env.dt < 0.05 || env.dt > 3600) bad('dt must be a number of seconds from 0.05 to 3600')
  if (!num(env.duration) || env.duration <= 0 || env.duration > MAX_DURATION) bad(`duration must be a number of seconds up to ${MAX_DURATION}`)
  if (num(env.dt) && num(env.duration)) {
    const ticks = env.duration / env.dt
    if (Math.abs(ticks - Math.round(ticks)) > 1e-9) bad('duration must be a whole number of ticks (a multiple of dt)')
    else if (ticks > MAX_TICKS) bad(`duration / dt is ${ticks} ticks; at most ${MAX_TICKS}`)
  }
  if (env.start !== undefined && !(num(env.start) && env.start >= 0 && env.start < 86400)) bad('start must be seconds after midnight (0 to 86399)')
  if (env.seed !== undefined && !Number.isInteger(env.seed)) bad('seed must be a whole number')
  if (env.scene !== undefined && !SCENES.includes(env.scene)) bad(`scene must be one of ${SCENES.join(', ')}`)
  if (!isObj(env.vars) || Object.keys(env.vars).length === 0) return [...problems, 'vars must describe at least one variable']
  const vars = env.vars
  for (const [name, v] of Object.entries(vars)) {
    const w = `var "${name}"`
    if (!THING.test(name)) bad(`${w}: names are small letters, digits and _`)
    if (!isObj(v)) { bad(`${w} must be an object`); continue }
    if (!num(v.min) || !num(v.max) || v.min >= v.max) bad(`${w}: min and max must be numbers with min < max`)
    else if (!num(v.init) || v.init < v.min || v.init > v.max) bad(`${w}: init must be a number between min and max`)
    if (v.safe !== undefined && !(Array.isArray(v.safe) && v.safe.length === 2 && v.safe.every(num) && v.safe[0] < v.safe[1])) bad(`${w}: safe must be [low, high]`)
  }
  const known = (name) => Object.hasOwn(vars, name)
  const sensors = env.sensors ?? []
  if (!Array.isArray(sensors)) bad('sensors must be a list')
  else {
    const seen = new Set()
    for (const s of sensors) {
      const w = `sensor "${s?.name}"`
      if (!isObj(s) || !THING.test(s.name ?? '')) { bad('every sensor needs a name (small letters, digits, _)'); continue }
      if (seen.has(s.name)) bad(`${w}: duplicate name`)
      seen.add(s.name)
      if (!known(s.var)) bad(`${w}: var "${s.var}" is not a variable`)
      if (s.noise !== undefined && !(num(s.noise) && s.noise >= 0)) bad(`${w}: noise must be 0 or more`)
      if (s.round !== undefined && !(num(s.round) && s.round > 0)) bad(`${w}: round must be more than 0`)
    }
  }
  const actuators = env.actuators ?? []
  const actNames = new Set()
  if (!Array.isArray(actuators)) bad('actuators must be a list')
  else {
    for (const a of actuators) {
      const w = `actuator "${a?.name}"`
      if (!isObj(a) || !THING.test(a.name ?? '')) { bad('every actuator needs a name (small letters, digits, _)'); continue }
      if (actNames.has(a.name)) bad(`${w}: duplicate name`)
      actNames.add(a.name)
      if (!KINDS.includes(a.kind)) bad(`${w}: kind must be one of ${KINDS.join(', ')}`)
      if (a.kind === 'choice') {
        if (!(Array.isArray(a.states) && a.states.length >= 2 && a.states.length <= 6 && a.states.every((x) => THING.test(x)) && new Set(a.states).size === a.states.length)) bad(`${w}: a choice needs 2 to 6 different states`)
        else if (a.init !== undefined && !a.states.includes(a.init)) bad(`${w}: init must be one of its states`)
      } else if (a.init !== undefined && !(num(a.init) && a.init >= 0 && a.init <= (a.kind === 'onoff' ? 1 : 100))) bad(`${w}: init must be ${a.kind === 'onoff' ? '0 or 1' : '0 to 100'}`)
      for (const e of a.effects ?? []) {
        if (!isObj(e) || !known(e.var)) { bad(`${w}: an effect names an unknown variable "${e?.var}"`); continue }
        if (e.needs !== undefined && !known(e.needs)) bad(`${w}: needs "${e.needs}" is not a variable`)
        if (e.toward !== undefined) {
          if (!(num(e.toward) || (isObj(e.toward) && known(e.toward.var))) || !num(e.rate)) bad(`${w}: a drift effect needs toward (a number or { var }) and rate`)
        } else if (!num(e.perSecond)) bad(`${w}: an effect needs perSecond (or toward and rate)`)
        if (e.when !== undefined && a.kind === 'choice' && !(a.states ?? []).includes(e.when)) bad(`${w}: when "${e.when}" is not one of its states`)
      }
      for (const [r, amount] of Object.entries(a.cost ?? {})) if (!num(amount) || amount < 0) bad(`${w}: cost ${r} must be 0 or more`)
    }
  }
  const dyn = env.dynamics ?? []
  const ids = new Set()
  if (!Array.isArray(dyn)) bad('dynamics must be a list')
  else {
    dyn.forEach((d, i) => {
      const w = `dynamics[${i}]`
      if (!isObj(d) || !DYNAMICS.includes(d.kind)) { bad(`${w}: kind must be one of ${DYNAMICS.join(', ')}`); return }
      if (d.id !== undefined) { if (ids.has(d.id)) bad(`${w}: duplicate id`); ids.add(d.id) }
      if (!known(d.var)) bad(`${w}: var "${d.var}" is not a variable`)
      if (d.scaleBy !== undefined && !known(d.scaleBy)) bad(`${w}: scaleBy "${d.scaleBy}" is not a variable`)
      if (d.kind === 'cycle' && !['mean', 'amplitude', 'peakHour'].every((k) => num(d[k]))) bad(`${w}: cycle needs mean, amplitude and peakHour`)
      if (d.kind === 'daylight') {
        if (!['sunrise', 'sunset', 'peak'].every((k) => num(d[k])) || d.sunrise >= d.sunset) bad(`${w}: daylight needs sunrise < sunset and peak`)
        if (d.dimBy !== undefined && !known(d.dimBy)) bad(`${w}: dimBy "${d.dimBy}" is not a variable`)
      }
      if (d.kind === 'sum') {
        if (!Array.isArray(d.parts) || d.parts.length === 0) bad(`${w}: sum needs parts`)
        else for (const p of d.parts) if (!(isObj(p) && (known(p.var) || actNames.has(p.actuator)))) bad(`${w}: a part must name a variable or an actuator`)
      }
      if ((d.kind === 'rate' || d.kind === 'arrivals' || d.kind === 'drain') && !num(d.perSecond)) bad(`${w}: ${d.kind} needs perSecond`)
      if (d.kind === 'drift' && (!(num(d.toward) || (isObj(d.toward) && known(d.toward.var))) || !num(d.rate))) bad(`${w}: drift needs toward and rate`)
      if (d.kind === 'drain' && !(isObj(d.whenActuator) && actNames.has(d.whenActuator.name))) bad(`${w}: drain needs whenActuator.name`)
    })
  }
  const events = env.events ?? []
  if (!Array.isArray(events)) bad('events must be a list')
  else {
    events.forEach((e, i) => {
      const w = `events[${i}]`
      if (!isObj(e) || !num(e.at) || e.at < 0 || (num(env.duration) && e.at > env.duration)) { bad(`${w}: at must be seconds inside the run`); return }
      if (num(env.dt) && Math.abs(e.at / env.dt - Math.round(e.at / env.dt)) > 1e-9) bad(`${w}: at must be a multiple of dt (${env.dt}) so the event lands on a tick`)
      if (e.id !== undefined && !THING.test(e.id)) bad(`${w}: id is small letters, digits and _`)
      for (const key of ['add', 'set', 'after', 'rate']) {
        if (e[key] === undefined) continue
        if (!isObj(e[key])) { bad(`${w}: ${key} must be an object of variable: number`); continue }
        for (const [name, v] of Object.entries(e[key])) if (!known(name) || !num(v)) bad(`${w}: ${key} "${name}" must be a variable with a number`)
      }
      if ((e.rate !== undefined || e.after !== undefined) && !(num(e.duration) && e.duration > 0)) bad(`${w}: rate and after need a duration`)
      if (e.repeatEvery !== undefined && !(num(e.repeatEvery) && e.repeatEvery > 0)) bad(`${w}: repeatEvery must be more than 0`)
      if (!e.add && !e.set && !e.rate) bad(`${w}: an event needs add, set or rate`)
    })
  }
  if (env.keyVars !== undefined && !(Array.isArray(env.keyVars) && env.keyVars.every(known))) bad('keyVars must list variables')
  return problems
}

/** The environment with defaults filled in, events expanded (repeats), and lookups the simulator uses. Throws EnvError. */
export function normalizeEnv(input, extraEvents = []) {
  const env = clone(input)
  env.events = [...(env.events ?? []), ...extraEvents]
  const problems = validateEnv(env)
  if (problems.length) throw new EnvError(problems[0])
  env.start ??= 0
  env.seed ??= 1
  env.sensors ??= []
  env.actuators ??= []
  env.dynamics ??= []
  env.ticks = Math.round(env.duration / env.dt)
  env.varNames = Object.keys(env.vars)
  env.varIndex = Object.fromEntries(env.varNames.map((n, i) => [n, i]))
  env.actIndex = Object.fromEntries(env.actuators.map((a, i) => [a.name, i]))
  env.sensorIndex = Object.fromEntries(env.sensors.map((s, i) => [s.name, i]))
  env.keyVars ??= env.varNames.slice(0, 3)
  env.resourceNames = [...new Set(env.actuators.flatMap((a) => Object.keys(a.cost ?? {})))].sort()
  // Repeating events become separate occurrences; every occurrence has a number.
  const occ = []
  env.events.forEach((e, index) => {
    const id = e.id ?? `event${index + 1}`
    const step = e.repeatEvery ?? Infinity
    for (let n = 0, at = e.at; (n === 0 ? at <= env.duration + 1e-9 : at < env.duration - 1e-9) && n < 1000; n++, at += step) occ.push({ ...e, id, at, n, label: e.label ?? id, order: index })
  })
  env.occurrences = occ.sort((a, b) => a.at - b.at || a.order - b.order)
  return env
}

/** A run of two hours or less shows a stopwatch (minutes and seconds); a longer one shows the time of day with day and night. */
export const isShortRun = (env) => env.duration <= 7200

/** Seconds -> "14:10" on the clock of the run (or "02:35", minutes and seconds, for a short run). */
export function clockText(env, t) {
  if (isShortRun(env)) {
    const secs = Math.floor(t + 1e-6)
    return `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`
  }
  const total = Math.floor(env.start + t + 1e-6)
  const h = Math.floor(total / 3600) % 24
  const m = Math.floor((total % 3600) / 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
/** Hours into the day (0 to 24) at `t` seconds into the run. */
export const hourOf = (env, t) => (((env.start + t) / 3600) % 24 + 24) % 24
