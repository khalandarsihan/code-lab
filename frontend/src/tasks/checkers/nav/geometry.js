// Small 2D geometry helpers for the continuous robot engine. Pure functions, no imports. Units are centimetres; x grows to the
// right and y grows DOWN (like an SVG). Headings are degrees clockwise from north (north = up the screen).

export const DEG = Math.PI / 180
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

/** Unit vector for a heading in degrees (0 = north/up, 90 = east/right). */
export const dirOf = (headingDeg) => {
  const a = headingDeg * DEG
  return [Math.sin(a), -Math.cos(a)]
}

/** Heading wrapped to [0, 360). */
export const wrap360 = (h) => {
  const r = h % 360
  return r < 0 ? r + 360 : r
}

/** Distance from point (px,py) to segment (x1,y1)-(x2,y2) and the closest point on it. */
export function closestOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const len2 = dx * dx + dy * dy
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2
  t = clamp(t, 0, 1)
  const cx = x1 + t * dx
  const cy = y1 + t * dy
  return { x: cx, y: cy, d: Math.hypot(px - cx, py - cy), t }
}

/** Distance from a point to a polyline (list of [x,y]). */
export function distanceToPolyline(px, py, points) {
  let best = Infinity
  for (let i = 0; i + 1 < points.length; i++) {
    const d = closestOnSegment(px, py, points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]).d
    if (d < best) best = d
  }
  return best
}

/** Closest point of an axis-aligned rectangle (x,y = top left) to a point; `inside` when the point is within it. */
export function closestOnRect(px, py, x, y, w, h) {
  const cx = clamp(px, x, x + w)
  const cy = clamp(py, y, y + h)
  return { x: cx, y: cy, d: Math.hypot(px - cx, py - cy), inside: px >= x && px <= x + w && py >= y && py <= y + h }
}

/** First hit of the ray (ox,oy)+t*(dx,dy), t in [0,max], with a segment. Returns t or Infinity. */
export function raySegment(ox, oy, dx, dy, x1, y1, x2, y2) {
  const ex = x2 - x1
  const ey = y2 - y1
  const den = dx * ey - dy * ex
  if (Math.abs(den) < 1e-12) return Infinity
  const t = ((x1 - ox) * ey - (y1 - oy) * ex) / den
  const u = ((x1 - ox) * dy - (y1 - oy) * dx) / den
  return t >= 0 && u >= 0 && u <= 1 ? t : Infinity
}

/** First hit of a ray with a circle (the ray starts outside it); Infinity when it misses. */
export function rayCircle(ox, oy, dx, dy, cx, cy, r) {
  const fx = ox - cx
  const fy = oy - cy
  const b = fx * dx + fy * dy
  const c = fx * fx + fy * fy - r * r
  const disc = b * b - c
  if (disc < 0) return Infinity
  const s = Math.sqrt(disc)
  const t1 = -b - s
  if (t1 >= 0) return t1
  const t2 = -b + s
  return t2 >= 0 && c > 0 ? t2 : Infinity
}

/** The four edges of a rectangle as segments. */
export const rectEdges = (x, y, w, h) => [
  [x, y, x + w, y],
  [x + w, y, x + w, y + h],
  [x + w, y + h, x, y + h],
  [x, y + h, x, y],
]

/** A tiny seeded random generator (mulberry32). In-house so the engine has no dependency and is reproducible. */
export function makeRandom(seed) {
  let s = (Number(seed) || 1) >>> 0
  const uniform = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  /** Roughly normal (mean 0, sd 1): the sum of four uniforms, rescaled. */
  const gauss = () => ((uniform() + uniform() + uniform() + uniform()) - 2) * Math.sqrt(3)
  return { uniform, gauss }
}
