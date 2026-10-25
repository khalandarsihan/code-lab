// A continuous robot world, defined in JSON. Pure: no imports from the app. Units are centimetres, x to the right, y DOWN,
// headings in degrees clockwise from north (north = up the screen).
//
//   {
//     "name": "Straight corridor",
//     "width": 200, "height": 100,                     the arena (a rectangle with walls on its edges), up to 600 x 600
//     "arena": { "shape": "ring", "r": 50 },           OR a round sumo ring (no walls: leaving the ring loses). width/height are set from r
//     "start": { "x": 20, "y": 50, "heading": 90 },
//     "robot": { "radius": 6, "wheelBase": 10, "maxSpeed": 30, "maxAccel": 150,
//                "sensors": { "distance": ["front","left","right"], "line": ["left","center","right"], "bumper": true, "light": true } },     (no "sensors" at all = just the front distance sensor)
//     "walls": [ { "x1": 60, "y1": 0, "x2": 60, "y2": 60 } ],
//     "obstacles": [ { "shape": "circle", "x": 80, "y": 40, "r": 8 }, { "shape": "rect", "x": 100, "y": 10, "w": 20, "h": 30 } ],
//     "lines": [ { "points": [[10,50],[190,50]], "width": 3 }, { "circle": { "x": 50, "y": 50, "r": 48 }, "width": 3 } ],
//     "zones": [ { "id": "goal", "kind": "goal", "shape": "rect", "x": 180, "y": 40, "w": 20, "h": 20 } ],
//     "targets": [ { "x": 120, "y": 50, "r": 5 } ],     discs the robot can push
//     "light": { "ambient": 20, "sources": [ { "x": 10, "y": 10, "intensity": 80, "radius": 40 } ], "schedule": [ { "t": 5, "ambient": 5 } ] },
//     "maxTime": 30,                                   simulated seconds before the run times out
//     "onCollision": "stop"                            "stop": the robot stops and goes on (a bump is counted); "end": the run ends (crashed)
//     "noise": { "seed": 7, "distance": 0.5, "line": 1, "light": 1 }    only when a task asks for it
//     "opponent": { "strategy": "charger", "start": { "x": 80, "y": 50, "heading": 270 }, "speed": 75, "power": 1.2 }    sumo: a scripted second robot (ring arenas)
//   }
//
// `normalizeNavWorld` accepts this and returns one canonical shape with every default filled in.
import { rectEdges } from './geometry.js'

export const DT = 0.02 // the fixed timestep, seconds
export const MAX_ARENA = 600
export const MAX_TIME = 120
export const DEFAULT_TIME = 30
export const DISTANCE_SENSORS = ['front', 'left', 'right']
export const LINE_SENSORS = ['left', 'center', 'right']
export const ZONE_KINDS = ['start', 'goal', 'zone']
export const COLLISION_MODES = ['stop', 'end']
export const OPPONENTS = ['idle', 'sparring', 'spinner', 'charger', 'edge']

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const num = (v) => typeof v === 'number' && Number.isFinite(v)
const FIELDS = ['name', 'width', 'height', 'arena', 'start', 'robot', 'walls', 'obstacles', 'lines', 'zones', 'targets', 'light', 'maxTime', 'onCollision', 'noise', 'opponent']
const ROBOT_FIELDS = ['radius', 'wheelBase', 'maxSpeed', 'maxAccel', 'sensors', 'maxRange', 'lineSpacing', 'lineAhead', 'distanceAngle']

export const DEFAULT_ROBOT = Object.freeze({
  radius: 6,
  wheelBase: 10,
  maxSpeed: 30, // cm/s per wheel
  maxAccel: 150, // cm/s^2 per wheel
  maxRange: 100, // cm, the distance sensors' range
  lineSpacing: 2.5, // cm between the line sensors
  lineAhead: 5, // cm in front of the centre, where the line sensors look at the floor
  distanceAngle: 30, // degrees: where the left and right distance sensors point
})

/** Problems with a world (empty = fine). */
export function validateNavWorld(raw) {
  const problems = []
  if (!isObj(raw)) return ['the world must be an object']
  for (const key of Object.keys(raw)) if (!FIELDS.includes(key)) problems.push(`world: unknown field "${key}"`)
  const ring = isObj(raw.arena) && raw.arena.shape === 'ring'
  if (raw.arena !== undefined) {
    if (!isObj(raw.arena) || !['rect', 'ring'].includes(raw.arena.shape)) problems.push('world.arena.shape must be "rect" or "ring"')
    else if (ring && !(num(raw.arena.r) && raw.arena.r >= 20 && raw.arena.r <= MAX_ARENA / 2)) problems.push(`world.arena.r must be a number from 20 to ${MAX_ARENA / 2}`)
  }
  if (!ring) {
    for (const k of ['width', 'height']) if (!(num(raw[k]) && raw[k] >= 40 && raw[k] <= MAX_ARENA)) problems.push(`world.${k} must be a number from 40 to ${MAX_ARENA}`)
  }
  if (!isObj(raw.start) || !num(raw.start.x) || !num(raw.start.y) || !num(raw.start.heading ?? 0)) problems.push('world.start needs x, y and heading')
  if (raw.maxTime !== undefined && !(num(raw.maxTime) && raw.maxTime >= 1 && raw.maxTime <= MAX_TIME)) problems.push(`world.maxTime must be from 1 to ${MAX_TIME} seconds`)
  if (raw.onCollision !== undefined && !COLLISION_MODES.includes(raw.onCollision)) problems.push(`world.onCollision must be one of ${COLLISION_MODES.join(', ')}`)
  if (raw.robot !== undefined) {
    if (!isObj(raw.robot)) problems.push('world.robot must be an object')
    else {
      for (const key of Object.keys(raw.robot)) if (!ROBOT_FIELDS.includes(key)) problems.push(`world.robot: unknown field "${key}"`)
      const range = { radius: [3, 15], wheelBase: [4, 30], maxSpeed: [5, 100], maxAccel: [10, 100000], maxRange: [10, 300], lineSpacing: [0.5, 8], lineAhead: [0, 15], distanceAngle: [0, 80] }
      for (const [k, [lo, hi]] of Object.entries(range)) if (raw.robot[k] !== undefined && !(num(raw.robot[k]) && raw.robot[k] >= lo && raw.robot[k] <= hi)) problems.push(`world.robot.${k} must be from ${lo} to ${hi}`)
      const s = raw.robot.sensors
      if (s !== undefined) {
        if (!isObj(s)) problems.push('world.robot.sensors must be an object')
        else {
          for (const key of Object.keys(s)) if (!['distance', 'line', 'bumper', 'light'].includes(key)) problems.push(`world.robot.sensors: unknown sensor "${key}"`)
          if (s.distance !== undefined && !(Array.isArray(s.distance) && s.distance.every((m) => DISTANCE_SENSORS.includes(m)))) problems.push('world.robot.sensors.distance must list "front", "left" and/or "right"')
          if (s.line !== undefined && !(Array.isArray(s.line) && s.line.length <= 3 && s.line.every((m) => LINE_SENSORS.includes(m)))) problems.push('world.robot.sensors.line must list "left", "center" and/or "right"')
          for (const k of ['bumper', 'light']) if (s[k] !== undefined && typeof s[k] !== 'boolean') problems.push(`world.robot.sensors.${k} must be true or false`)
        }
      }
    }
  }
  const list = (key, max, each) => {
    if (raw[key] === undefined) return
    if (!Array.isArray(raw[key]) || raw[key].length > max) return void problems.push(`world.${key} must be a list of at most ${max}`)
    raw[key].forEach((item, i) => each(item, `world.${key}[${i}]`))
  }
  list('walls', 40, (w, at) => { if (!isObj(w) || !['x1', 'y1', 'x2', 'y2'].every((k) => num(w[k]))) problems.push(`${at}: needs x1, y1, x2, y2`) })
  list('obstacles', 40, (o, at) => {
    if (!isObj(o)) return void problems.push(`${at}: must be an object`)
    if (o.shape === 'circle') { if (!(num(o.x) && num(o.y) && num(o.r) && o.r > 0)) problems.push(`${at}: a circle needs x, y and r`) }
    else if (o.shape === 'rect') { if (!(num(o.x) && num(o.y) && num(o.w) && num(o.h) && o.w > 0 && o.h > 0)) problems.push(`${at}: a rect needs x, y, w and h`) }
    else problems.push(`${at}: shape must be "circle" or "rect"`)
  })
  list('lines', 20, (l, at) => {
    if (!isObj(l) || !num(l.width ?? 3) || (l.width ?? 3) <= 0 || (l.width ?? 3) > 20) return void problems.push(`${at}: needs a width from 0 to 20`)
    if (l.circle !== undefined) { if (!isObj(l.circle) || !num(l.circle.x) || !num(l.circle.y) || !num(l.circle.r) || l.circle.r <= 0) problems.push(`${at}: circle needs x, y and r`) }
    else if (!Array.isArray(l.points) || l.points.length < 2 || l.points.length > 400 || !l.points.every((p) => Array.isArray(p) && p.length === 2 && p.every(num))) problems.push(`${at}: needs 2 to 400 points [x, y]`)
  })
  list('zones', 20, (z, at) => {
    if (!isObj(z)) return void problems.push(`${at}: must be an object`)
    if (!ZONE_KINDS.includes(z.kind)) problems.push(`${at}: kind must be one of ${ZONE_KINDS.join(', ')}`)
    if (z.shape === 'circle') { if (!(num(z.x) && num(z.y) && num(z.r) && z.r > 0)) problems.push(`${at}: a circle needs x, y and r`) }
    else if (z.shape === 'rect') { if (!(num(z.x) && num(z.y) && num(z.w) && num(z.h) && z.w > 0 && z.h > 0)) problems.push(`${at}: a rect needs x, y, w and h`) }
    else problems.push(`${at}: shape must be "circle" or "rect"`)
  })
  list('targets', 10, (t, at) => { if (!isObj(t) || !(num(t.x) && num(t.y) && num(t.r) && t.r > 0)) problems.push(`${at}: needs x, y and r`) })
  if (raw.light !== undefined) {
    const L = raw.light
    if (!isObj(L)) problems.push('world.light must be an object')
    else {
      if (L.ambient !== undefined && !(num(L.ambient) && L.ambient >= 0 && L.ambient <= 100)) problems.push('world.light.ambient must be from 0 to 100')
      if (L.sources !== undefined && !(Array.isArray(L.sources) && L.sources.length <= 10 && L.sources.every((s) => isObj(s) && num(s.x) && num(s.y) && num(s.intensity) && num(s.radius) && s.radius > 0))) problems.push('world.light.sources: up to 10 of { x, y, intensity, radius }')
      if (L.schedule !== undefined && !(Array.isArray(L.schedule) && L.schedule.length <= 20 && L.schedule.every((s) => isObj(s) && num(s.t) && s.t >= 0 && num(s.ambient) && s.ambient >= 0 && s.ambient <= 100))) problems.push('world.light.schedule: up to 20 of { t, ambient } (seconds, 0 to 100)')
    }
  }
  if (raw.noise !== undefined) {
    if (!isObj(raw.noise)) problems.push('world.noise must be an object')
    else for (const [k, v] of Object.entries(raw.noise)) if (!['seed', 'distance', 'line', 'light'].includes(k) || !num(v) || v < 0) problems.push('world.noise: seed, distance, line and light must be numbers from 0')
  }
  if (raw.opponent !== undefined) {
    const o = raw.opponent
    if (!isObj(o)) problems.push('world.opponent must be an object')
    else {
      for (const key of Object.keys(o)) if (!['strategy', 'start', 'speed', 'radius', 'power'].includes(key)) problems.push(`world.opponent: unknown field "${key}"`)
      if (!OPPONENTS.includes(o.strategy)) problems.push(`world.opponent.strategy must be one of ${OPPONENTS.join(', ')}`)
      if (!isObj(o.start) || !num(o.start.x) || !num(o.start.y) || !num(o.start.heading ?? 0)) problems.push('world.opponent.start needs x, y and heading')
      if (o.speed !== undefined && !(num(o.speed) && o.speed >= 10 && o.speed <= 100)) problems.push('world.opponent.speed must be from 10 to 100')
      if (o.power !== undefined && !(num(o.power) && o.power >= 0.5 && o.power <= 2)) problems.push('world.opponent.power must be from 0.5 to 2')
      if (o.radius !== undefined && !(num(o.radius) && o.radius >= 3 && o.radius <= 15)) problems.push('world.opponent.radius must be from 3 to 15')
      if (!ring) problems.push('world.opponent needs a round arena (arena: { shape: "ring", r })')
    }
  }
  return problems
}

/** The canonical world: every default filled in, the arena edges as walls, the ring described. Throws on an invalid world. */
export function normalizeNavWorld(raw) {
  const problems = validateNavWorld(raw)
  if (problems.length) throw new Error(problems[0])
  const ring = raw.arena?.shape === 'ring' ? { r: raw.arena.r, cx: raw.arena.r, cy: raw.arena.r } : null
  const width = ring ? ring.r * 2 : raw.width
  const height = ring ? ring.r * 2 : raw.height
  const robot = { ...DEFAULT_ROBOT, ...(raw.robot ?? {}) }
  robot.sensors = {
    // a robot with no "sensors" at all carries the front distance sensor; one that lists its sensors carries just those
    distance: raw.robot?.sensors?.distance ?? (raw.robot?.sensors ? [] : ['front']),
    line: raw.robot?.sensors?.line ?? [],
    bumper: raw.robot?.sensors?.bumper ?? false,
    light: raw.robot?.sensors?.light ?? false,
  }
  const walls = (raw.walls ?? []).map((w) => ({ x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }))
  const border = ring ? [] : rectEdges(0, 0, width, height).map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2, border: true }))
  const lines = (raw.lines ?? []).map((l) => {
    const lineWidth = l.width ?? 3
    if (l.circle) {
      // A painted circle is a closed polyline with enough corners to look round.
      const n = Math.max(24, Math.min(180, Math.ceil(l.circle.r * 1.2)))
      const points = Array.from({ length: n + 1 }, (_, i) => [l.circle.x + l.circle.r * Math.sin((2 * Math.PI * i) / n), l.circle.y - l.circle.r * Math.cos((2 * Math.PI * i) / n)])
      return { points, width: lineWidth, circle: { ...l.circle }, dark: l.dark ?? 0, track: l.track === true }
    }
    return { points: l.points.map((p) => [p[0], p[1]]), width: lineWidth, dark: l.dark ?? 0, track: l.track === true }
  })
  const light = raw.light ? {
    ambient: raw.light.ambient ?? 50,
    sources: (raw.light.sources ?? []).map((s) => ({ ...s })),
    schedule: [...(raw.light.schedule ?? [])].sort((a, b) => a.t - b.t),
  } : null
  return {
    name: raw.name ?? '',
    width,
    height,
    ring,
    start: { x: raw.start.x, y: raw.start.y, heading: raw.start.heading ?? 0 },
    robot,
    walls,
    border,
    obstacles: (raw.obstacles ?? []).map((o) => ({ ...o })),
    lines,
    zones: (raw.zones ?? []).map((z, i) => ({ ...z, id: z.id ?? `${z.kind}${i + 1}` })),
    targets: (raw.targets ?? []).map((t) => ({ ...t })),
    light,
    maxTime: raw.maxTime ?? DEFAULT_TIME,
    onCollision: raw.onCollision ?? 'stop',
    noise: raw.noise ? { seed: raw.noise.seed ?? 1, distance: raw.noise.distance ?? 0, line: raw.noise.line ?? 0, light: raw.noise.light ?? 0 } : null,
    opponent: raw.opponent ? { strategy: raw.opponent.strategy, start: { x: raw.opponent.start.x, y: raw.opponent.start.y, heading: raw.opponent.start.heading ?? 0 }, speed: raw.opponent.speed, radius: raw.opponent.radius ?? 6, power: raw.opponent.power ?? 1 } : null,
  }
}

/** The ambient light level (0 to 100) at time t: it starts at `ambient` and moves in straight lines to each scheduled level. */
export function ambientAt(light, t) {
  if (!light) return 0
  let a = light.ambient
  let prevT = 0
  for (const step of light.schedule) {
    if (t < step.t) return a + ((step.ambient - a) * (t - prevT)) / Math.max(1e-9, step.t - prevT)
    a = step.ambient
    prevT = step.t
  }
  return a
}
