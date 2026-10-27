// Seeded pseudo-random numbers for the ML engine. Nothing here calls Math.random: the same seed always gives the same numbers,
// in the browser, in verify-lessons and on the marker. (mulberry32; written for this project, no library.)

/** A generator for numbers in [0, 1). `rng.int(n)` is a whole number from 0 to n - 1, `rng.shuffle(list)` returns a shuffled copy. */
export function makeRng(seed = 1) {
  let s = (Number(seed) || 0) >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  next.int = (n) => Math.floor(next() * n)
  next.shuffle = (list) => {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = next.int(i + 1)
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }
  return next
}
