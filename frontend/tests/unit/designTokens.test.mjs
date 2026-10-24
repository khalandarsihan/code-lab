import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Every text/background pair the design system uses must reach WCAG AA (4.5:1).
const css = readFileSync(new URL('../../src/ui/tokens.css', import.meta.url), 'utf8')
const token = (name) => {
  const m = new RegExp(`--ds-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)
  assert.ok(m, `token --ds-${name} exists`)
  return m[1]
}
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const atLeast = (fg, bg, min = 4.5) => assert.ok(ratio(token(fg), token(bg)) >= min, `${fg} on ${bg}: ${ratio(token(fg), token(bg)).toFixed(2)} < ${min}`)

test('body and muted text on the page and card backgrounds', () => {
  for (const bg of ['bg', 'surface', 'surface-2']) {
    atLeast('text', bg)
    atLeast('text-muted', bg)
  }
})

test('primary button, links and status colours', () => {
  atLeast('primary-ink', 'primary')
  atLeast('primary-ink', 'primary-hover')
  atLeast('primary', 'surface')
  atLeast('primary-soft-ink', 'primary-soft')
  for (const tone of ['success', 'warning', 'danger']) {
    atLeast(`${tone}-ink`, `${tone}-soft`)
  }
  atLeast('success', 'surface')
  atLeast('danger', 'surface')
  atLeast('focus', 'surface', 3)
})

test('every course accent works as text on white, and its ink on its soft tint', () => {
  for (const c of ['blue', 'indigo', 'purple', 'pink', 'orange', 'amber', 'green', 'teal']) {
    atLeast(`accent-${c}`, 'surface')
    atLeast(`accent-${c}-ink`, `accent-${c}-soft`)
    atLeast(`accent-${c}-ink`, 'surface')
  }
})

test('the accent names match the fixed palette of the server', () => {
  const server = readFileSync(new URL('../../../codelab/constants.py', import.meta.url), 'utf8')
  const colors = /COURSE_COLORS = \(([^)]*)\)/.exec(server)[1].match(/"([a-z]+)"/g).map((s) => s.replaceAll('"', ''))
  for (const c of colors) assert.ok(css.includes(`[data-accent='${c}']`), `${c} has a data-accent rule`)
})

test('no physical left/right properties in the new stylesheets (RTL-ready)', () => {
  for (const file of ['../../src/ui/ui.css', '../../src/ui/tokens.css', '../../src/layout/app.css', '../../src/pages/pages.css', '../../src/pages/login.css']) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8')
    const bad = text.match(/(^|[\s;{])(margin|padding|border)-(left|right)\s*:|(^|[\s;{])(left|right)\s*:|text-align\s*:\s*(left|right)|float\s*:\s*(left|right)/gm)
    assert.equal(bad, null, `${file}: ${bad}`)
  }
})
