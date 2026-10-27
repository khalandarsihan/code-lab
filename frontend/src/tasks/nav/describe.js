// Plain-language descriptions of what the navigation robot did. Pure: they return an i18n key and its values, so the text follows
// the language of the page. Used for the end-of-run message, the screen reader announcements and the failure marker.

export const SENSOR_NAMES = {
  distance: 'distance', distance_left: 'distance_left', distance_right: 'distance_right',
  line_left: 'line_left', line_center: 'line_center', line_right: 'line_right', bumper: 'bumper', light: 'light',
}
const LINE_SIDES = ['line_left', 'line_center', 'line_right']
const SEE_DARK = 40
const SEE_WHITE = 60

const sec = (t) => (Math.round(t * 10) / 10).toFixed(1)

/** The frame at (or just before) time t. Frames are in time order, so a binary search finds it. */
export function frameAtTime(frames, t) {
  let lo = 0
  let hi = frames.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (frames[mid].t <= t) lo = mid
    else hi = mid - 1
  }
  return frames[lo]
}

/** What the line sensors saw in a frame: [{ sensor: 'line_left', seen: 'white' | 'line' | 'edge' }]. */
export function lineSeen(frame) {
  return LINE_SIDES.filter((s) => frame.s[s] !== undefined).map((sensor) => {
    const v = frame.s[sensor]
    return { sensor, seen: v >= SEE_WHITE ? 'white' : v <= SEE_DARK ? 'line' : 'edge' }
  })
}

/**
 * The end-of-run message: { key, values, tone, list? }. `list` holds the sensor sentences that go into `{{seen}}`
 * (the page translates each one with `nav.seen.<sensor>.<what>`).
 */
export function outcomeText(run, world) {
  const { outcome: o, metrics: m } = run
  const goal = world.zones.some((z) => z.kind === 'goal')
  const f = o.failure
  switch (o.end) {
    case 'reached_goal': return { key: 'nav.result.goal', values: { time: sec(o.goalAt) }, tone: 'good' }
    case 'crashed': return { key: 'nav.result.crashed', values: { time: sec(f?.t ?? m.time) }, tone: 'bad' }
    case 'stuck': return { key: 'nav.result.stuck', values: { time: sec(f?.t ?? m.time) }, tone: 'bad' }
    case 'out_of_ring': return { key: 'nav.result.outOfRing', values: { time: sec(m.time) }, tone: 'bad' }
    case 'won': return { key: 'nav.result.won', values: { time: sec(m.time) }, tone: 'good' }
    case 'lost': return { key: 'nav.result.lost', values: { time: sec(m.time) }, tone: 'bad' }
    case 'draw': return { key: 'nav.result.draw', values: { time: sec(m.time) }, tone: 'info' }
    case 'infinite_loop': return { key: 'nav.result.loop', values: { time: sec(m.time) }, tone: 'bad' }
    case 'error': return { key: `nav.result.error.${o.code}`, values: { message: o.message }, tone: 'bad', fallback: o.message }
    default: break
  }
  if (m.offLineAt !== null && f?.kind === 'off_line') {
    const frame = frameAtTime(run.frames, m.offLineAt)
    return { key: 'nav.result.offLine', values: { time: sec(m.offLineAt) }, tone: 'bad', list: frame ? lineSeen(frame) : [] }
  }
  if (o.end === 'timeout' && world.opponent) return { key: 'nav.result.timeoutSumo', values: { limit: world.maxTime }, tone: 'info' }
  if (o.end === 'timeout') return { key: goal ? 'nav.result.timeoutGoal' : 'nav.result.timeout', values: { limit: world.maxTime }, tone: 'bad' }
  const hasFront = world.robot.sensors.distance.includes('front')
  if (hasFront && Number.isFinite(o.frontGap) && o.frontGap < world.robot.maxRange) return { key: 'nav.result.finishedGap', values: { time: sec(m.time), gap: (Math.round(o.frontGap * 10) / 10).toFixed(1) }, tone: 'info' }
  return { key: 'nav.result.finished', values: { time: sec(m.time) }, tone: 'info' }
}

/** Events worth announcing during a replay: bumps, the goal, the moment the line was lost. Sorted by time. */
export function runEvents(run) {
  const events = run.bumps.map((b) => ({ t: b.t, key: 'nav.event.bump', values: { time: sec(b.t) } }))
  if (run.outcome.end === 'won') events.push({ t: run.metrics.time, key: 'nav.event.won', values: { time: sec(run.metrics.time) } })
  if (run.outcome.end === 'lost') events.push({ t: run.metrics.time, key: 'nav.event.lost', values: { time: sec(run.metrics.time) } })
  if (run.outcome.goalAt !== null) events.push({ t: run.outcome.goalAt, key: 'nav.event.goal', values: { time: sec(run.outcome.goalAt) } })
  if (run.metrics.offLineAt !== null) events.push({ t: run.metrics.offLineAt, key: 'nav.event.offLine', values: { time: sec(run.metrics.offLineAt) } })
  return events.sort((a, b) => a.t - b.t)
}

/** One sentence for a frame, for the screen reader when stepping: where the robot is and what it reads. */
export function frameText(frame) {
  const parts = Object.entries(frame.s).filter(([k]) => k !== 'bumper').map(([k, v]) => ({ sensor: k, value: Math.round(v) }))
  return { key: 'nav.frame', values: { time: sec(frame.t), x: Math.round(frame.x), y: Math.round(frame.y), heading: Math.round(((frame.h % 360) + 360) % 360) }, parts }
}

/** The sentence for an end-of-run message, with the sensor sentences of a lost line put in. */
export function sayOutcome(t, text) {
  const values = { ...text.values }
  if (text.list) {
    const parts = text.list.map(({ sensor, seen }) => t(`nav.seen.${sensor}.${seen}`))
    values.seen = parts.length ? t('nav.result.seenWrap', { list: parts.join(', ') }) : ''
  }
  return t(text.key, { ...values, defaultValue: text.fallback ?? text.key }).trim()
}

/** Which readings the graph can plot for this robot. */
export function graphChoices(world) {
  const s = world.robot.sensors
  return [
    ...s.distance.map((m) => (m === 'front' ? 'distance' : `distance_${m}`)),
    ...s.line.map((m) => `line_${m}`),
    ...(s.light ? ['light'] : []),
    'vl', 'vr',
  ]
}

