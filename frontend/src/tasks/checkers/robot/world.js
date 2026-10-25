// A robot grid world, defined in JSON. Pure: no imports from the app.
//
//   {
//     "width": 5, "height": 3,                       up to 15 x 15 (omit when "rows" is used)
//     "start": { "x": 0, "y": 0, "dir": "east" },    x counts from the left, y from the TOP; north is up
//     "goal": { "x": 4, "y": 2 },                    optional
//     "walls": [ { "x": 2, "y": 1 } ],
//     "items": [ { "x": 1, "y": 0, "kind": "item" } ],   kind "item" (to collect) or "key" (opens every locked door)
//     "doors": [ { "x": 3, "y": 0 } ],                 locked until the robot holds a key
//     "dropZones": [ { "x": 4, "y": 0 } ],            where items must be delivered ("deliverAll")
//     "capacity": 1,                                   how many things the robot can hold
//     "stepLimit": 200                                 moves, turns, pick ups, put downs and waits
//   }
//
// Shorthand: "rows": ["S..#.", ".i..G"] with  . empty  # wall  S start  G goal  i item  k key  D door  x drop zone
// (and "startDir" for the direction). `normalizeWorld` accepts both and returns one canonical shape.
import { DIRECTIONS } from './ast.js'

export const MAX_SIZE = 15
export const MAX_STEP_LIMIT = 2000
export const DEFAULT_STEP_LIMIT = 200
export const DELTA = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }
export const LEFT_OF = { north: 'west', west: 'south', south: 'east', east: 'north' }
export const RIGHT_OF = { north: 'east', east: 'south', south: 'west', west: 'north' }

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const FIELDS = ['width', 'height', 'rows', 'startDir', 'start', 'goal', 'walls', 'items', 'doors', 'dropZones', 'capacity', 'stepLimit', 'name']
const CELL_CHARS = new Set(['.', '#', 'S', 'G', 'i', 'k', 'D', 'x'])

/** Expands "rows" into the canonical fields. Returns { world, problems }. */
function fromRows(raw, problems) {
  const rows = raw.rows
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_SIZE || !rows.every((r) => typeof r === 'string' && [...r].length >= 1)) {
    problems.push(`rows must be 1 to ${MAX_SIZE} texts`)
    return {}
  }
  const width = [...rows[0]].length
  const out = { width, height: rows.length, walls: [], items: [], doors: [], dropZones: [], goal: undefined, start: undefined }
  rows.forEach((row, y) => {
    const chars = [...row]
    if (chars.length !== width) problems.push(`rows: row ${y + 1} is ${chars.length} wide but the first row is ${width}`)
    chars.forEach((ch, x) => {
      if (!CELL_CHARS.has(ch)) return void problems.push(`rows: unknown character "${ch}" in row ${y + 1}`)
      const at = { x, y }
      if (ch === '#') out.walls.push(at)
      else if (ch === 'S') out.start = { ...at, dir: raw.startDir ?? 'east' }
      else if (ch === 'G') out.goal = at
      else if (ch === 'i') out.items.push({ ...at, kind: 'item' })
      else if (ch === 'k') out.items.push({ ...at, kind: 'key' })
      else if (ch === 'D') out.doors.push(at)
      else if (ch === 'x') out.dropZones.push(at)
    })
  })
  // Only what the rows say: an explicit "goal" or "start" field stays when the rows have no G or S.
  for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key]
  return out
}

/** Checks a world. Returns the list of problems (empty = fine). */
export function validateWorld(raw) {
  return normalize(raw).problems
}

/** The canonical world, or throws an Error listing every problem. */
export function normalizeWorld(raw) {
  const { world, problems } = normalize(raw)
  if (problems.length) throw new Error(problems.join('; '))
  return world
}

function normalize(raw) {
  const problems = []
  if (!isObj(raw)) return { problems: ['the world must be an object'] }
  for (const k of Object.keys(raw)) if (!FIELDS.includes(k)) problems.push(`unknown world field "${k}"`)
  const src = raw.rows !== undefined ? { ...raw, ...fromRows(raw, problems) } : raw
  const width = src.width
  const height = src.height
  const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi
  if (!intIn(width, 1, MAX_SIZE) || !intIn(height, 1, MAX_SIZE)) problems.push(`width and height must be whole numbers from 1 to ${MAX_SIZE}`)
  const inside = (p) => isObj(p) && intIn(p.x, 0, (width ?? 0) - 1) && intIn(p.y, 0, (height ?? 0) - 1)
  const list = (name, max) => {
    const v = src[name] ?? []
    if (!Array.isArray(v) || v.length > max) { problems.push(`${name} must be a list of at most ${max}`); return [] }
    return v
  }
  const place = (name, p) => (inside(p) ? { x: p.x, y: p.y } : (problems.push(`${name}: a position is outside the grid`), null))

  const start = inside(src.start) && DIRECTIONS.includes(src.start.dir) ? { x: src.start.x, y: src.start.y, dir: src.start.dir } : null
  if (!start) problems.push(`start must be { x, y, dir } inside the grid, with dir one of ${DIRECTIONS.join(', ')}`)
  let goal = null
  if (src.goal !== undefined && src.goal !== null) goal = place('goal', src.goal)
  const walls = list('walls', 225).map((p) => place('walls', p)).filter(Boolean)
  const items = list('items', 40).map((p, i) => {
    const at = place('items', p)
    if (!at) return null
    const kind = p.kind ?? 'item'
    if (kind !== 'item' && kind !== 'key') { problems.push('items: kind must be "item" or "key"'); return null }
    return { id: i, ...at, kind }
  }).filter(Boolean)
  const doors = list('doors', 40).map((p) => place('doors', p)).filter(Boolean)
  const dropZones = list('dropZones', 40).map((p) => place('dropZones', p)).filter(Boolean)
  const capacity = src.capacity ?? 1
  if (!intIn(capacity, 1, 40)) problems.push('capacity must be a whole number from 1 to 40')
  const stepLimit = src.stepLimit ?? DEFAULT_STEP_LIMIT
  if (!intIn(stepLimit, 1, MAX_STEP_LIMIT)) problems.push(`stepLimit must be a whole number from 1 to ${MAX_STEP_LIMIT}`)

  // Nothing may share a cell with a wall; the start cannot be a door; doors need a key to exist.
  const key = (p) => `${p.x},${p.y}`
  const wallSet = new Set(walls.map(key))
  const doorSet = new Set(doors.map(key))
  if (wallSet.size !== walls.length) problems.push('walls has the same cell twice')
  if (start && (wallSet.has(key(start)) || doorSet.has(key(start)))) problems.push('the start is on a wall or a door')
  if (goal && wallSet.has(key(goal))) problems.push('the goal is on a wall')
  for (const i of items) if (wallSet.has(key(i)) || doorSet.has(key(i))) problems.push('an item is on a wall or a door')
  for (const d of doors) if (wallSet.has(key(d))) problems.push('a door is on a wall')
  if (doors.length > 0 && !items.some((i) => i.kind === 'key')) problems.push('there are doors but no key')
  if (new Set(items.map(key)).size !== items.length) problems.push('two items share a cell')

  const world = { width, height, start, goal, walls, items, doors, dropZones, capacity, stepLimit, name: typeof src.name === 'string' ? src.name : '' }
  if (problems.length === 0 && start) {
    // The start must not be walled in completely and everything must be reachable ignoring doors (a door needs its key).
    const reach = reachable(world)
    if (goal && !reach.has(key(goal))) problems.push('the goal cannot be reached from the start')
    for (const i of items) if (!reach.has(key(i))) problems.push(`an item at ${key(i)} cannot be reached`)
  }
  return { world, problems }
}

/** Cells the robot could walk to (doors count as open). Used to reject impossible worlds. */
export function reachable(world) {
  const wall = new Set(world.walls.map((p) => `${p.x},${p.y}`))
  const seen = new Set([`${world.start.x},${world.start.y}`])
  const queue = [[world.start.x, world.start.y]]
  while (queue.length) {
    const [x, y] = queue.pop()
    for (const [dx, dy] of Object.values(DELTA)) {
      const nx = x + dx
      const ny = y + dy
      const k = `${nx},${ny}`
      if (nx < 0 || ny < 0 || nx >= world.width || ny >= world.height || wall.has(k) || seen.has(k)) continue
      seen.add(k)
      queue.push([nx, ny])
    }
  }
  return seen
}
