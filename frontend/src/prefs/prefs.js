// The person's own display choices: theme (system / light / dark), sound effects (off until they turn them on) and reduced motion.
// Kept in this browser, once per signed-in user (several students can share a school computer) and once for the device, so the
// sign-in page uses the last theme that was chosen here. Nothing is sent to a server.
import { useSyncExternalStore } from 'react'

const KEY = 'codelab.prefs.v1'
export const THEME_CHOICES = ['system', 'light', 'dark']
export const MOTION_CHOICES = ['system', 'reduced']
export const DEFAULTS = Object.freeze({ theme: 'system', sound: false, motion: 'system' })

/** Anything stored is checked before it is used. */
export function sanitize(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  return {
    theme: THEME_CHOICES.includes(r.theme) ? r.theme : DEFAULTS.theme,
    sound: r.sound === true,
    motion: MOTION_CHOICES.includes(r.motion) ? r.motion : DEFAULTS.motion,
  }
}

/** 'light' or 'dark' for a choice and the system's preference. */
export const resolveTheme = (choice, systemDark) => (choice === 'dark' || (choice !== 'light' && systemDark) ? 'dark' : 'light')

const storage = () => {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}
const keyFor = (user) => (user ? `${KEY}:${user}` : KEY)
const readKey = (key) => {
  try {
    const text = storage()?.getItem(key)
    return text ? sanitize(JSON.parse(text)) : null
  } catch {
    return null
  }
}
const writeKey = (key, value) => {
  try {
    storage()?.setItem(key, JSON.stringify(value))
  } catch {
    /* private window or full storage: the choice lasts until the page is closed */
  }
}

let user = null
let current = { ...DEFAULTS, ...(readKey(KEY) ?? {}), sound: false }
const listeners = new Set()
const systemDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
const systemReduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export const getPrefs = () => current
export const isReducedMotion = () => current.motion === 'reduced' || systemReduced()

/** Puts the choices on <html>: data-theme="light|dark" and data-motion="reduced|full" (read by the stylesheets). */
export function applyPrefs(prefs = current) {
  const root = globalThis.document?.documentElement
  if (!root) return
  root.dataset.theme = resolveTheme(prefs.theme, systemDark())
  root.dataset.motion = prefs.motion === 'reduced' || systemReduced() ? 'reduced' : 'full'
}

function commit(next) {
  current = next
  applyPrefs(current)
  listeners.forEach((fn) => fn())
}

export function setPref(name, value) {
  const next = sanitize({ ...current, [name]: value })
  if (JSON.stringify(next) === JSON.stringify(current)) return
  commit(next)
  writeKey(keyFor(user), next)
  // the device remembers the theme and the motion choice (for the sign-in page), never the sound
  writeKey(KEY, { ...next, sound: false })
}

/** The signed-in user changed (or signed out): load that person's choices; a new user starts from the device's. */
export function setPrefsUser(next) {
  user = next || null
  const mine = user ? readKey(keyFor(user)) : null
  const device = readKey(KEY) ?? DEFAULTS
  commit(mine ?? { ...device, sound: false })
}

/** Called once before the first render so the page never flashes the wrong theme. */
export function initPrefs() {
  applyPrefs(current)
  if (typeof matchMedia === 'function') {
    const follow = () => applyPrefs(current)
    matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', follow)
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', follow)
  }
}

const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function usePrefs() {
  return [useSyncExternalStore(subscribe, getPrefs, getPrefs), setPref]
}

// ---- the theme that is on the page now ('light' or 'dark'), for the parts that draw their own colours (code editor, Blockly) ----
const readTheme = () => (globalThis.document?.documentElement?.dataset.theme === 'dark' ? 'dark' : 'light')
const subscribeTheme = (fn) => {
  const root = globalThis.document?.documentElement
  if (!root || typeof MutationObserver !== 'function') return () => {}
  const observer = new MutationObserver(fn)
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}

/** 'light' or 'dark': the theme in use, whether chosen or taken from the system. */
export function useResolvedTheme() {
  return useSyncExternalStore(subscribeTheme, readTheme, () => 'light')
}
