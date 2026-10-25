// Plain-language descriptions of what the robot did. Pure: they return an i18n key and its values, so the text follows the
// language of the page (and screen readers get one sentence per frame).
const cell = (x, y) => ({ col: x + 1, row: y + 1 })

/** The sentence for one frame of a run (used for the screen reader and the step counter). */
export function frameText(frame) {
  const base = { step: frame.step, ...cell(frame.x, frame.y), dir: `dir.${frame.dir}` }
  const key = {
    start: 'robot.frame.start', move: 'robot.frame.move', turn: 'robot.frame.turn', pick: 'robot.frame.pick', pick_none: 'robot.frame.pickNone',
    pick_full: 'robot.frame.pickFull', drop: 'robot.frame.drop', drop_none: 'robot.frame.dropNone', wait: 'robot.frame.wait', crash: 'robot.frame.crash',
  }[frame.event]
  if (frame.event === 'crash') return { key: `robot.frame.crash.${frame.crash.reason}`, values: { ...base, ...cell(frame.crash.x, frame.crash.y) }, dirs: ['dir'] }
  return { key, values: base, dirs: ['dir'] }
}

/** The end-of-run message: a key, its values, and which values are direction names that need translating. */
export function outcomeText(outcome, metrics, world) {
  const here = cell(outcome.position.x, outcome.position.y)
  const steps = metrics.steps
  switch (outcome.end) {
    case 'crashed':
      return { key: `robot.result.crashed.${outcome.crash.reason}`, values: { step: outcome.crash.step, ...cell(outcome.crash.x, outcome.crash.y) }, tone: 'bad' }
    case 'out_of_steps':
      return { key: 'robot.result.outOfSteps', values: { limit: world.stepLimit }, tone: 'bad' }
    case 'infinite_loop':
      return { key: outcome.code === 'repeats' ? 'robot.result.loopRepeats' : 'robot.result.loopIterations', values: { limit: 1000 }, tone: 'bad' }
    case 'error':
      return { key: `robot.result.error.${outcome.code}`, values: { message: outcome.message }, tone: 'bad', fallback: outcome.message }
    default:
      break
  }
  if (world.goal && outcome.atGoal) return { key: 'robot.result.goal', values: { steps }, tone: 'good' }
  if (world.goal) return { key: 'robot.result.finishedAway', values: { ...here, gcol: world.goal.x + 1, grow: world.goal.y + 1 }, tone: 'info' }
  return { key: 'robot.result.finished', values: { steps, picked: outcome.itemsPickedUp, total: outcome.itemsTotal }, tone: 'info' }
}

/** A line per row of the grid for screen readers: "Row 2: empty, wall, robot facing east, goal". */
export function rowDescriptions(world, frame) {
  const wall = new Set(world.walls.map((p) => `${p.x},${p.y}`))
  const doors = new Set(world.doors.map((p) => `${p.x},${p.y}`))
  const drops = new Set(world.dropZones.map((p) => `${p.x},${p.y}`))
  const itemAt = new Map()
  for (const [id, x, y] of frame.items) itemAt.set(`${x},${y}`, world.items[id]?.kind ?? 'item')
  return Array.from({ length: world.height }, (_, y) =>
    Array.from({ length: world.width }, (_, x) => {
      const k = `${x},${y}`
      const parts = []
      if (wall.has(k)) parts.push('wall')
      if (doors.has(k)) parts.push(frame.doors.includes(k) ? 'doorOpen' : 'door')
      if (world.goal && world.goal.x === x && world.goal.y === y) parts.push('goal')
      if (drops.has(k)) parts.push('drop')
      if (itemAt.has(k)) parts.push(itemAt.get(k))
      if (frame.x === x && frame.y === y) parts.push(`robot.${frame.dir}`)
      return parts.length ? parts : ['empty']
    }),
  )
}

/** Turn angles that never spin the long way round: one angle (degrees, may exceed 360) per frame. */
export function frameAngles(frames) {
  const ANGLE = { north: 0, east: 90, south: 180, west: 270 }
  const out = []
  let angle = frames.length ? ANGLE[frames[0].dir] : 0
  let previous = frames.length ? frames[0].dir : 'north'
  for (const f of frames) {
    let delta = ANGLE[f.dir] - ANGLE[previous]
    if (delta > 180) delta -= 360
    if (delta < -180) delta += 360
    angle += delta
    previous = f.dir
    out.push(angle)
  }
  return out
}
