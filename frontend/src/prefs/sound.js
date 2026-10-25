// Sound effects, made on the spot with the Web Audio API: no sound files, no downloads, nothing is fetched.
// They are OFF until the person turns them on (and a teacher can switch them off for a class). Every sound is short, soft and
// made of a few plain notes, and never plays from a page that has not been touched yet.
import { getPrefs } from './prefs.js'

// A sound is a list of notes: { f: Hz, at: seconds from the start, d: length in seconds, type, g: loudness 0..1 }.
export const SOUNDS = {
  tap: [{ f: 660, at: 0, d: 0.07, type: 'sine', g: 0.5 }],
  success: [
    { f: 523.25, at: 0, d: 0.14, type: 'triangle', g: 0.6 },
    { f: 783.99, at: 0.12, d: 0.26, type: 'triangle', g: 0.6 },
  ],
  star: [
    { f: 523.25, at: 0, d: 0.12, type: 'triangle', g: 0.55 },
    { f: 659.25, at: 0.1, d: 0.12, type: 'triangle', g: 0.55 },
    { f: 783.99, at: 0.2, d: 0.12, type: 'triangle', g: 0.55 },
    { f: 1046.5, at: 0.3, d: 0.4, type: 'triangle', g: 0.6 },
  ],
  badge: [
    { f: 659.25, at: 0, d: 0.1, type: 'sine', g: 0.55 },
    { f: 880, at: 0.09, d: 0.1, type: 'sine', g: 0.55 },
    { f: 1318.5, at: 0.18, d: 0.45, type: 'sine', g: 0.55 },
  ],
  levelUp: [
    { f: 392, at: 0, d: 0.12, type: 'triangle', g: 0.55 },
    { f: 523.25, at: 0.12, d: 0.12, type: 'triangle', g: 0.55 },
    { f: 659.25, at: 0.24, d: 0.12, type: 'triangle', g: 0.55 },
    { f: 783.99, at: 0.36, d: 0.12, type: 'triangle', g: 0.55 },
    { f: 1046.5, at: 0.48, d: 0.5, type: 'triangle', g: 0.6 },
  ],
  // not a buzzer: a soft two-note "try again" that goes down a little
  tryAgain: [
    { f: 440, at: 0, d: 0.12, type: 'sine', g: 0.35 },
    { f: 349.23, at: 0.13, d: 0.2, type: 'sine', g: 0.35 },
  ],
}

const MASTER = 0.18 // the whole thing stays quiet

let allowed = true // a teacher can switch sound off for the student's class
export const setSoundAllowed = (value) => {
  allowed = value !== false
}
export const soundOn = () => allowed && getPrefs().sound === true

let ctx = null
const makeContext = () => {
  const Ctor = globalThis.AudioContext ?? globalThis.webkitAudioContext
  return Ctor ? new Ctor() : null
}

/** Plays a sound if sound is on. Returns true when notes were scheduled. Never throws. */
export function play(name, { force = false, create = makeContext } = {}) {
  const notes = SOUNDS[name]
  if (!notes || (!force && !soundOn())) return false
  try {
    ctx ??= create()
    if (!ctx) return false
    if (ctx.state === 'suspended') ctx.resume?.()
    const out = ctx.createGain()
    out.gain.value = MASTER
    out.connect(ctx.destination)
    const now = ctx.currentTime
    for (const n of notes) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = n.type
      osc.frequency.value = n.f
      const start = now + n.at
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(n.g, start + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.d)
      osc.connect(gain)
      gain.connect(out)
      osc.start(start)
      osc.stop(start + n.d + 0.05)
    }
    return true
  } catch {
    return false
  }
}

/** For tests: forget the audio context. */
export const resetSound = () => {
  ctx = null
  allowed = true
}
