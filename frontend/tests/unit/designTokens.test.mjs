import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Every text/background pair the design system uses must reach WCAG AA (4.5:1), in the light theme AND the dark one.
const css = readFileSync(new URL('../../src/ui/tokens.css', import.meta.url), 'utf8')
const block = (selector) => {
  const start = css.indexOf(selector)
  assert.ok(start >= 0, `${selector} exists`)
  return css.slice(start, css.indexOf('\n}', start))
}
const blocks = { light: block(':root {'), dark: block(":root[data-theme='dark'] {") }
const token = (theme, name) => {
  const m = new RegExp(`--ds-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(blocks[theme])
  assert.ok(m, `token --ds-${name} exists in the ${theme} theme`)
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
const THEMES = ['light', 'dark']
const atLeast = (theme, fg, bg, min = 4.5) => {
  const r = ratio(token(theme, fg), token(theme, bg))
  assert.ok(r >= min, `${theme}: ${fg} on ${bg}: ${r.toFixed(2)} < ${min}`)
}
const ACCENTS = ['blue', 'indigo', 'purple', 'pink', 'orange', 'amber', 'green', 'teal']

test('both themes define exactly the same tokens', () => {
  const names = (theme) => [...blocks[theme].matchAll(/--ds-([a-z0-9-]+):/g)].map((m) => m[1])
  const light = new Set(names('light'))
  for (const n of names('dark')) assert.ok(light.has(n), `${n} (dark) also exists in light`)
  // the colour tokens of the light theme are all re-defined for dark (sizes, fonts and radii are shared)
  const colour = [...light].filter((n) => /^(bg|surface|border|text|primary|focus|success|warning|danger|accent)/.test(n) && !/^text-(xs|sm|md|lg|xl|2xl|3xl)$/.test(n))
  const dark = new Set(names('dark'))
  for (const n of colour) assert.ok(dark.has(n), `${n} is defined for the dark theme`)
})

test('body and muted text on the page and card backgrounds', () => {
  for (const theme of THEMES)
    for (const bg of ['bg', 'surface', 'surface-2']) {
      atLeast(theme, 'text', bg)
      atLeast(theme, 'text-muted', bg)
    }
})

test('primary button, links and status colours', () => {
  for (const theme of THEMES) {
    atLeast(theme, 'primary-ink', 'primary')
    atLeast(theme, 'primary-ink', 'primary-hover')
    atLeast(theme, 'primary', 'surface')
    atLeast(theme, 'primary', 'bg')
    atLeast(theme, 'primary-soft-ink', 'primary-soft')
    for (const tone of ['success', 'warning', 'danger']) atLeast(theme, `${tone}-ink`, `${tone}-soft`)
    atLeast(theme, 'success', 'surface')
    atLeast(theme, 'danger', 'surface')
    atLeast(theme, 'warning', 'surface')
    atLeast(theme, 'focus', 'surface', 3)
    atLeast(theme, 'focus', 'bg', 3)
    atLeast(theme, 'border-strong', 'surface', 3) // the edge of an input must be seen (WCAG 1.4.11)
  }
})

test('solid fills carry white text and stand out from the page in both themes', () => {
  for (const theme of THEMES) {
    for (const solid of ['success-solid', 'danger-solid', 'danger-solid-hover']) {
      const r = ratio('#ffffff', token(theme, solid))
      assert.ok(r >= 4.5, `${theme}: white on ${solid}: ${r.toFixed(2)}`)
    }
    for (const solid of ['success-solid', 'danger-solid']) atLeast(theme, solid, 'surface', 3)
  }
})

test('every course accent works as text on a card, and its ink on its soft tint', () => {
  for (const theme of THEMES)
    for (const c of ACCENTS) {
      atLeast(theme, `accent-${c}`, 'surface')
      atLeast(theme, `accent-${c}`, `accent-${c}-soft`)
      atLeast(theme, `accent-${c}-ink`, `accent-${c}-soft`)
      atLeast(theme, `accent-${c}-ink`, 'surface')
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
