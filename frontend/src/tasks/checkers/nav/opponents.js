// The scripted sumo opponents. Each is a pure function from what is true now (where both robots are, where the ring is, the time)
// to two wheel speeds in percent. They know where the student's robot is exactly (they do not use sensors), they use no randomness
// and no memory, so the same match always plays out the same way. The student's robot has to be better than a rule, not luckier.
//
//   idle      stands still
//   sparring  a slow, gentle pusher: for practice
//   spinner   spins on the spot for 2.5 s, then lunges forward for 1 s in whatever direction it faces, and repeats
//   charger   turns to face the student's robot and drives straight at it
//   edge      keeps away from the edge of the ring, charges the student's robot only when it comes close, otherwise circles slowly
import { DEG, clamp } from './geometry.js'

export const STRATEGIES = ['idle', 'sparring', 'spinner', 'charger', 'edge']
export const PRACTICE_STRATEGIES = ['idle', 'sparring']

/** Compass bearing in degrees (north = 0, clockwise) from one point to another. */
export const bearing = (from, to) => Math.atan2(to.x - from.x, -(to.y - from.y)) / DEG
/** The smallest signed turn (degrees) from heading a to heading b. */
export const angleDiff = (a, b) => ((((b - a) % 360) + 540) % 360) - 180

/** Wheel speeds (percent) to face `target` (a compass heading) and drive at `speed` once roughly lined up. */
function steerTo(me, target, speed) {
  const e = angleDiff(me.heading, target)
  if (Math.abs(e) > 25) return e > 0 ? [60, -60] : [-60, 60]
  return [clamp(speed + 0.8 * e, -100, 100), clamp(speed - 0.8 * e, -100, 100)]
}

export function decide(strategy, { me, foe, ring, t, speed }) {
  switch (strategy) {
    case 'idle': return [0, 0]
    case 'sparring': return steerTo(me, bearing(me, foe), speed ?? 35)
    case 'spinner': {
      const phase = t % 3.5
      return phase < 2.5 ? [70, -70] : [speed ?? 70, speed ?? 70]
    }
    case 'charger': return steerTo(me, bearing(me, foe), speed ?? 75)
    case 'edge': {
      const centre = { x: ring.cx, y: ring.cy }
      const fromCentre = Math.hypot(me.x - ring.cx, me.y - ring.cy)
      if (fromCentre > ring.r - 18) return steerTo(me, bearing(me, centre), 50) // too close to the edge: head back in
      if (Math.hypot(foe.x - me.x, foe.y - me.y) < 55 && Math.hypot(foe.x - ring.cx, foe.y - ring.cy) < ring.r - 6) return steerTo(me, bearing(me, foe), speed ?? 70)
      if (fromCentre > ring.r * 0.45) return steerTo(me, bearing(me, centre), 40)
      return [35, -35] // look around
    }
    default: return [0, 0]
  }
}
