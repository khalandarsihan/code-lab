// The continuous robot simulator: a differential-drive robot in a 2D world, stepped by a fixed timestep (DT = 20 ms) with a
// hand-written integrator. Deterministic: the same commands in the same world always give the same numbers. Randomness is
// only used when a world asks for sensor noise, and then it comes from a seeded generator written in this package.
//
// This is a SIMPLIFIED model made for teaching (see the README, "The continuous robot engine"): no wheel slip, no motor
// dynamics beyond a speed limit and an acceleration limit, no inertia in collisions, and sensors that are idealised
// (a distance sensor is one ray; a reflectance sensor looks at one small spot of the floor).
import { DEG, clamp, closestOnRect, closestOnSegment, dirOf, distanceToPolyline, makeRandom, rayCircle, raySegment, rectEdges, wrap360 } from './geometry.js'
import { DT, normalizeNavWorld } from './world.js'

const SPOT = 0.8 // cm: the radius of the floor area a reflectance sensor looks at
const CONTACT_HOLD = 5 // ticks the bumper stays pressed after a bump (and a bump is only counted again after that)
const MOVING = 1 // cm/s: slower than this does not count as "moving" for the line error
const OFF_LINE = 4 // cm: farther than this from the line centre means the robot has lost the line

export class NoSensor extends Error {
  constructor(sensor) {
    super(sensor)
    this.sensor = sensor
  }
}

export const inZone = (z, x, y) => (z.shape === 'circle' ? Math.hypot(x - z.x, y - z.y) <= z.r : x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h)

export function createSim(worldInput) {
  const world = normalizeNavWorld(worldInput)
  const R = world.robot
  const rng = world.noise ? makeRandom(world.noise.seed) : null
  const statics = [...world.border, ...world.walls] // segments
  const obstacleEdges = world.obstacles.filter((o) => o.shape === 'rect').flatMap((o) => rectEdges(o.x, o.y, o.w, o.h).map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2 })))
  const circles = world.obstacles.filter((o) => o.shape === 'circle')
  const trackLine = world.lines.find((l) => l.track) ?? world.lines[0] ?? null
  const goals = world.zones.filter((z) => z.kind === 'goal')
  const lastLightChange = world.light?.schedule.at(-1)?.t ?? 0

  const s = {
    tick: 0,
    t: 0,
    x: world.start.x,
    y: world.start.y,
    heading: world.start.heading, // unwrapped degrees; wrap360 for what a program sees
    vl: 0,
    vr: 0, // actual wheel speeds, cm/s
    cmdL: 0,
    cmdR: 0,
    ideal: false, // true while move() / turn() steer the wheels directly (no acceleration limit)
    lamp: 0,
    contactLeft: 0,
    bumps: [], // [{ t, x, y }]
    pushed: false,
    bodies: world.targets.map((tg, i) => ({ id: `target${i + 1}`, kind: 'target', x: tg.x, y: tg.y, r: tg.r })),
    outOfRing: false,
    goalAt: null,
    goalId: null,
    // metrics
    distance: 0,
    sensorReads: 0,
    lineErrSum: 0,
    lineErrMax: 0,
    lineErrN: 0,
    offLineAt: null,
    offLinePose: null,
    commandedFor: 0, // seconds in a row the wheels were commanded but the robot did not get anywhere
    stuckAnchor: { t: 0, x: world.start.x, y: world.start.y, heading: world.start.heading },
    stuck: false,
    ended: null, // 'crashed' when onCollision is "end" and the robot hit something
  }

  // ---- the world as sensors see it -----------------------------------------------------------------------------------
  function ambientAt(t) {
    const L = world.light
    if (!L) return 0
    let a = L.ambient
    let prevT = 0
    for (const step of L.schedule) {
      if (t < step.t) return a + ((step.ambient - a) * (t - prevT)) / Math.max(1e-9, step.t - prevT)
      a = step.ambient
      prevT = step.t
    }
    return a
  }
  function lightAt(x, y, t) {
    const L = world.light
    if (!L) return 0
    let v = ambientAt(t)
    for (const src of L.sources) {
      const d = Math.hypot(x - src.x, y - src.y)
      v += src.intensity / (1 + (d / src.radius) ** 2)
    }
    return clamp(v, 0, 100)
  }
  function floorAt(x, y) {
    // 100 = bright floor, 0 = painted line. A painted line fades in over the sensor's spot, so the reading is smooth.
    let reading = 100
    for (const line of world.lines) {
      const d = distanceToPolyline(x, y, line.points)
      const cover = clamp((line.width / 2 + SPOT - d) / (2 * SPOT), 0, 1)
      reading = Math.min(reading, 100 - cover * (100 - line.dark))
    }
    return reading
  }
  function castRay(ox, oy, dx, dy, max) {
    let best = max
    for (const w of statics) best = Math.min(best, raySegment(ox, oy, dx, dy, w.x1, w.y1, w.x2, w.y2))
    for (const w of obstacleEdges) best = Math.min(best, raySegment(ox, oy, dx, dy, w.x1, w.y1, w.x2, w.y2))
    for (const c of circles) best = Math.min(best, rayCircle(ox, oy, dx, dy, c.x, c.y, c.r))
    for (const b of s.bodies) best = Math.min(best, rayCircle(ox, oy, dx, dy, b.x, b.y, b.r))
    return best
  }
  const noisy = (value, sd) => (rng && sd > 0 ? value + rng.gauss() * sd : value)
  const round2 = (v) => Math.round(v * 100) / 100

  const lineMount = { line_left: -R.lineSpacing, line_center: 0, line_right: R.lineSpacing }
  const distanceMount = { distance: ['front', 0], distance_left: ['left', -R.distanceAngle], distance_right: ['right', R.distanceAngle] }

  /** The reading a sensor would give right now (no counting, no noise): used for drawing and for the sensor dashboard. */
  function peek(name, withNoise = false) {
    if (name in distanceMount) {
      const [mount, angle] = distanceMount[name]
      if (!R.sensors.distance.includes(mount)) throw new NoSensor(name)
      const [dx, dy] = dirOf(s.heading + angle)
      const d = castRay(s.x + dx * R.radius, s.y + dy * R.radius, dx, dy, R.maxRange)
      return round2(clamp(withNoise ? noisy(d, world.noise?.distance ?? 0) : d, 0, R.maxRange))
    }
    if (name in lineMount) {
      if (!R.sensors.line.includes(name.slice(5))) throw new NoSensor(name)
      const [fx, fy] = dirOf(s.heading)
      const [rx, ry] = dirOf(s.heading + 90)
      const v = floorAt(s.x + fx * R.lineAhead + rx * lineMount[name], s.y + fy * R.lineAhead + ry * lineMount[name])
      return round2(clamp(withNoise ? noisy(v, world.noise?.line ?? 0) : v, 0, 100))
    }
    switch (name) {
      case 'bumper':
        if (!R.sensors.bumper) throw new NoSensor(name)
        return s.contactLeft > 0 || s.pushed
      case 'light': {
        if (!R.sensors.light) throw new NoSensor(name)
        const v = lightAt(s.x, s.y, s.t)
        return round2(clamp(withNoise ? noisy(v, world.noise?.light ?? 0) : v, 0, 100))
      }
      case 'heading': return round2(wrap360(s.heading))
      case 'time': return round2(s.t)
      default: throw new NoSensor(name)
    }
  }
  /** A reading as a PROGRAM gets it (counted, with noise when the world asks for it). */
  function read(name) {
    const v = peek(name, true)
    s.sensorReads++
    return v
  }

  // ---- collisions ----------------------------------------------------------------------------------------------------
  // The robot is a disc. Each overlap with a wall, obstacle or the border moves the disc out along the contact normal.
  function resolveStatics() {
    let hit = false
    for (let pass = 0; pass < 4; pass++) {
      let moved = false
      const push = (cx, cy, d, minD, nx, ny) => {
        if (d >= minD) return
        const out = minD - d
        s.x += nx * out
        s.y += ny * out
        moved = true
        hit = true
      }
      for (const w of [...statics, ...obstacleEdges]) {
        const c = closestOnSegment(s.x, s.y, w.x1, w.y1, w.x2, w.y2)
        if (c.d < R.radius) {
          let nx = (s.x - c.x) / (c.d || 1)
          let ny = (s.y - c.y) / (c.d || 1)
          if (c.d === 0) { // exactly on the wall: step away from the arena's middle
            nx = world.width / 2 - s.x
            ny = world.height / 2 - s.y
            const len = Math.hypot(nx, ny) || 1
            nx /= len
            ny /= len
          }
          push(c.x, c.y, c.d, R.radius, nx, ny)
        }
      }
      for (const o of world.obstacles) {
        if (o.shape === 'circle') {
          const d = Math.hypot(s.x - o.x, s.y - o.y)
          if (d < o.r + R.radius) push(o.x, o.y, d, o.r + R.radius, d === 0 ? 1 : (s.x - o.x) / d, d === 0 ? 0 : (s.y - o.y) / d)
        } else {
          const c = closestOnRect(s.x, s.y, o.x, o.y, o.w, o.h)
          if (c.inside) { // the centre is inside the rectangle: leave by the nearest side
            const exits = [[s.x - o.x, -1, 0], [o.x + o.w - s.x, 1, 0], [s.y - o.y, 0, -1], [o.y + o.h - s.y, 0, 1]].sort((a, b) => a[0] - b[0])[0]
            s.x += exits[1] * (exits[0] + R.radius)
            s.y += exits[2] * (exits[0] + R.radius)
            moved = true
            hit = true
          }
        }
      }
      if (!moved) break
    }
    return hit
  }

  function moveBodies() {
    s.pushed = false
    for (const b of s.bodies) {
      const d = Math.hypot(b.x - s.x, b.y - s.y)
      const min = b.r + R.radius
      if (d < min) {
        const nx = d === 0 ? 1 : (b.x - s.x) / d
        const ny = d === 0 ? 0 : (b.y - s.y) / d
        b.x += nx * (min - d)
        b.y += ny * (min - d)
        s.pushed = true
      }
      // a pushed disc stays inside the arena
      if (!world.ring) {
        b.x = clamp(b.x, b.r, world.width - b.r)
        b.y = clamp(b.y, b.r, world.height - b.r)
      }
    }
  }

  // ---- one tick ------------------------------------------------------------------------------------------------------
  function setCommand(left, right, ideal = false) {
    const m = R.maxSpeed
    s.cmdL = clamp(left, -m, m)
    s.cmdR = clamp(right, -m, m)
    s.ideal = ideal
  }
  function step() {
    // wheel speeds follow the commands, at most maxAccel faster per second (move() and turn() set them directly)
    if (s.ideal) {
      s.vl = s.cmdL
      s.vr = s.cmdR
    } else {
      const da = R.maxAccel * DT
      s.vl += clamp(s.cmdL - s.vl, -da, da)
      s.vr += clamp(s.cmdR - s.vr, -da, da)
    }
    // integrate the pose: heading changes by the difference of the wheel speeds, the robot travels along the middle heading
    const v = (s.vl + s.vr) / 2
    const omega = ((s.vl - s.vr) / R.wheelBase) / DEG // degrees per second, clockwise
    const mid = s.heading + (omega * DT) / 2
    const [dx, dy] = dirOf(mid)
    const x0 = s.x
    const y0 = s.y
    s.x += v * DT * dx
    s.y += v * DT * dy
    s.heading += omega * DT

    const hitStatic = resolveStatics()
    moveBodies()
    if (hitStatic) {
      if (s.contactLeft === 0) {
        s.bumps.push({ t: s.t + DT, x: s.x, y: s.y })
        if (world.onCollision === 'end') s.ended = 'crashed'
      }
      s.contactLeft = CONTACT_HOLD
      s.vl = 0
      s.vr = 0
    } else if (s.contactLeft > 0) s.contactLeft--

    s.tick++
    s.t = s.tick * DT
    const travelled = Math.hypot(s.x - x0, s.y - y0)
    s.distance += travelled

    // line error: how far the middle of the robot is from the track line while it is moving
    if (trackLine && Math.abs(v) > MOVING) {
      const err = distanceToPolyline(s.x, s.y, trackLine.points)
      s.lineErrSum += err
      s.lineErrN++
      if (err > s.lineErrMax) s.lineErrMax = err
      if (err > OFF_LINE && s.offLineAt === null) {
        s.offLineAt = s.t
        s.offLinePose = { x: s.x, y: s.y }
      }
    }
    if (s.goalAt === null) {
      const g = goals.find((z) => inZone(z, s.x, s.y))
      if (g) {
        s.goalAt = s.t
        s.goalId = g.id
      }
    }
    if (world.ring && Math.hypot(s.x - world.ring.cx, s.y - world.ring.cy) > world.ring.r) s.outOfRing = true

    // "stuck": the wheels have been asked to move for a while but the robot has not got anywhere (pressed against a wall)
    const asked = Math.abs(s.cmdL) > 1 || Math.abs(s.cmdR) > 1
    if (!asked) s.stuckAnchor = { t: s.t, x: s.x, y: s.y, heading: s.heading }
    else if (Math.hypot(s.x - s.stuckAnchor.x, s.y - s.stuckAnchor.y) > 1 || Math.abs(s.heading - s.stuckAnchor.heading) > 5) s.stuckAnchor = { t: s.t, x: s.x, y: s.y, heading: s.heading }
    else if (s.t - s.stuckAnchor.t >= 3) s.stuck = true
  }

  return {
    world,
    s,
    DT,
    step,
    setCommand,
    read,
    peek,
    ambientAt,
    lastLightChange,
    setLamp: (level) => { s.lamp = clamp(level, 0, 100) },
    zoneIds: () => world.zones.filter((z) => inZone(z, s.x, s.y)).map((z) => z.id),
    inGoal: () => goals.some((z) => inZone(z, s.x, s.y)),
    /** Distance from the front of the robot to what is straight ahead (the truth, no noise): how close it stopped to a wall. */
    frontGap: () => {
      const [dx, dy] = dirOf(s.heading)
      return castRay(s.x + dx * R.radius, s.y + dy * R.radius, dx, dy, 1000)
    },
    lineError: () => (trackLine ? distanceToPolyline(s.x, s.y, trackLine.points) : null),
    hasTrack: Boolean(trackLine),
  }
}
