import test from 'node:test'
import assert from 'node:assert/strict'

// a tiny browser: localStorage, matchMedia and document, installed before the modules are loaded
const store = new Map()
let dark = false
let reduced = false
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
globalThis.matchMedia = (q) => ({ matches: q.includes('dark') ? dark : q.includes('reduce') ? reduced : false, addEventListener() {}, removeEventListener() {} })
globalThis.document = { documentElement: { dataset: {} } }

const prefs = await import('../../src/prefs/prefs.js')
const sound = await import('../../src/prefs/sound.js')

test('sanitize: anything unknown falls back to the defaults', () => {
  assert.deepEqual(prefs.sanitize(null), { theme: 'system', sound: false, motion: 'system' })
  assert.deepEqual(prefs.sanitize({ theme: 'purple', sound: 'yes', motion: 'wild' }), { theme: 'system', sound: false, motion: 'system' })
  assert.deepEqual(prefs.sanitize({ theme: 'dark', sound: true, motion: 'reduced' }), { theme: 'dark', sound: true, motion: 'reduced' })
})

test('resolveTheme: a choice wins; System follows the system', () => {
  assert.equal(prefs.resolveTheme('dark', false), 'dark')
  assert.equal(prefs.resolveTheme('light', true), 'light')
  assert.equal(prefs.resolveTheme('system', true), 'dark')
  assert.equal(prefs.resolveTheme('system', false), 'light')
})

test('choosing a theme puts it on <html> and remembers it for the user and the device', () => {
  prefs.setPrefsUser('ann@school.test')
  prefs.setPref('theme', 'dark')
  assert.equal(document.documentElement.dataset.theme, 'dark')
  assert.equal(JSON.parse(store.get('codelab.prefs.v1:ann@school.test')).theme, 'dark')
  assert.equal(JSON.parse(store.get('codelab.prefs.v1')).theme, 'dark')
})

test('another user on the same computer starts from the device theme, but with sound off', () => {
  prefs.setPrefsUser('ann@school.test')
  prefs.setPref('sound', true)
  assert.equal(JSON.parse(store.get('codelab.prefs.v1')).sound, false, 'the device never remembers sound')
  prefs.setPrefsUser('ben@school.test')
  assert.equal(prefs.getPrefs().theme, 'dark')
  assert.equal(prefs.getPrefs().sound, false)
  prefs.setPrefsUser('ann@school.test')
  assert.equal(prefs.getPrefs().sound, true, "Ann's own choice comes back")
})

test('System follows the system, and a system request for less motion is honoured', () => {
  prefs.setPrefsUser('cy@school.test')
  prefs.setPref('theme', 'system')
  dark = true
  prefs.applyPrefs()
  assert.equal(document.documentElement.dataset.theme, 'dark')
  reduced = true
  prefs.applyPrefs()
  assert.equal(document.documentElement.dataset.motion, 'reduced')
  assert.equal(prefs.isReducedMotion(), true)
  dark = false
  reduced = false
})

test('a broken stored value is ignored', () => {
  prefs.setPrefsUser('fay@school.test')
  prefs.setPref('theme', 'dark')
  store.set('codelab.prefs.v1:dee@school.test', '{not json')
  prefs.setPrefsUser('dee@school.test')
  assert.equal(prefs.getPrefs().theme, 'dark', 'the device value is used')
})

// ---- sound -----------------------------------------------------------------------------------
function fakeAudio() {
  const log = { oscillators: 0, started: 0, resumed: 0, contexts: 0 }
  const node = () => ({ connect() {}, gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} } })
  const create = () => {
    log.contexts += 1
    return {
      state: 'suspended', currentTime: 0, destination: {},
      resume() { log.resumed += 1 },
      createGain: node,
      createOscillator() {
        log.oscillators += 1
        return { ...node(), frequency: { value: 0 }, start() { log.started += 1 }, stop() {} }
      },
    }
  }
  return { log, create }
}

test('sound is off by default: nothing is created and nothing plays', () => {
  sound.resetSound()
  prefs.setPrefsUser('eve@school.test')
  const { log, create } = fakeAudio()
  assert.equal(sound.play('success', { create }), false)
  assert.equal(log.contexts, 0, 'not even an audio context is made')
})

test('with sound on, every note of the sound is scheduled; a teacher switch turns it off again', () => {
  sound.resetSound()
  prefs.setPrefsUser('eve@school.test')
  prefs.setPref('sound', true)
  const { log, create } = fakeAudio()
  assert.equal(sound.play('star', { create }), true)
  assert.equal(log.started, sound.SOUNDS.star.length)
  assert.equal(log.resumed, 1)
  sound.setSoundAllowed(false)
  assert.equal(sound.play('success', { create }), false)
  assert.equal(log.started, sound.SOUNDS.star.length, 'nothing more was played')
  sound.setSoundAllowed(true)
})

test('an unknown sound, or no Web Audio, never throws', () => {
  sound.resetSound()
  prefs.setPref('sound', true)
  assert.equal(sound.play('nope', { create: () => null }), false)
  assert.equal(sound.play('tap', { create: () => null }), false)
  assert.equal(sound.play('tap', { create: () => { throw new Error('blocked') } }), false)
})

test('every sound is short, quiet and made of audible notes', () => {
  for (const [name, notes] of Object.entries(sound.SOUNDS)) {
    const end = Math.max(...notes.map((n) => n.at + n.d))
    assert.ok(end <= 1.1, `${name} lasts ${end}s`)
    for (const n of notes) {
      assert.ok(n.f >= 200 && n.f <= 2000, `${name}: ${n.f} Hz`)
      assert.ok(n.g > 0 && n.g <= 0.7, `${name}: loudness ${n.g}`)
    }
  }
})
