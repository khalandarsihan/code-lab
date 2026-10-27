// Seeded pseudo-random numbers, written for this project (no library). The simulation never calls Math.random: the same seed
// always gives the same numbers, in the browser, in verify-lessons and on the marker.

/** A stream of numbers in [0, 1): mulberry32. Call the returned function again for the next number. */
export function mulberry32(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const mix = (h) => {
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

/** A number in [0, 1) that depends only on (seed, a, b): "the random number for sensor `a` at tick `b`". Reading it twice gives the same value. */
export function unit(seed, a, b) {
  let h = mix((seed | 0) ^ 0x9e3779b9)
  h = mix(h ^ Math.imul((a | 0) + 0x7f4a7c15, 0x85ebca6b))
  h = mix(h ^ Math.imul((b | 0) + 0x165667b1, 0xc2b2ae35))
  return h / 4294967296
}

/** Noise in [-1, 1] that leans towards 0 (the average of two uniform numbers). */
export const noise = (seed, a, b) => unit(seed, a, b * 2) + unit(seed, a, b * 2 + 1) - 1
