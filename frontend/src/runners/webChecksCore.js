// Plain script (no import/export) so the SAME source runs inside the sandboxed
// preview iframe (injected as text), and in Node with jsdom (verify-lessons).
// Evaluates HTML/CSS tests against a document. Returns [{ label, pass, hint }].
function runWebTests(doc, tests) {
  var NAMED = {
    black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255],
    yellow: [255, 255, 0], orange: [255, 165, 0], purple: [128, 0, 128], pink: [255, 192, 203],
    brown: [165, 42, 42], gray: [128, 128, 128], grey: [128, 128, 128], lightgray: [211, 211, 211],
    lightgrey: [211, 211, 211], darkgray: [169, 169, 169], darkgrey: [169, 169, 169], silver: [192, 192, 192],
    navy: [0, 0, 128], darkblue: [0, 0, 139], lightblue: [173, 216, 230], skyblue: [135, 206, 235],
    royalblue: [65, 105, 225], teal: [0, 128, 128], cyan: [0, 255, 255], aqua: [0, 255, 255],
    lime: [0, 255, 0], darkgreen: [0, 100, 0], lightgreen: [144, 238, 144], olive: [128, 128, 0],
    maroon: [128, 0, 0], darkred: [139, 0, 0], crimson: [220, 20, 60], tomato: [255, 99, 71],
    coral: [255, 127, 80], gold: [255, 215, 0], khaki: [240, 230, 140], lightyellow: [255, 255, 224],
    beige: [245, 245, 220], ivory: [255, 255, 240], magenta: [255, 0, 255], violet: [238, 130, 238],
    indigo: [75, 0, 130], lavender: [230, 230, 250], salmon: [250, 128, 114], turquoise: [64, 224, 208],
    whitesmoke: [245, 245, 245], aliceblue: [240, 248, 255], tan: [210, 180, 140], chocolate: [210, 105, 30],
  }

  function toRgb(value) {
    var v = String(value == null ? '' : value).trim().toLowerCase()
    if (v === 'transparent') return 'rgba(0, 0, 0, 0)'
    var c = NAMED[v]
    var m
    if (!c && (m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v))) {
      var h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]
      c = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
    }
    if (c) return 'rgb(' + c.join(', ') + ')'
    if ((m = /^rgba?\(([^)]+)\)$/.exec(v))) {
      var p = m[1].split(/[\s,\/]+/).filter(Boolean)
      if (p.length >= 3) {
        var n = p.slice(0, 3).map(function (x) { return Math.round(parseFloat(x)) })
        var a = p.length > 3 ? parseFloat(p[3]) : 1
        return a >= 1 ? 'rgb(' + n.join(', ') + ')' : 'rgba(' + n.join(', ') + ', ' + a + ')'
      }
    }
    return null
  }

  function norm(prop, value) {
    var v = String(value == null ? '' : value).trim()
    var rgb = toRgb(v)
    if (rgb) return rgb
    v = v.toLowerCase().replace(/\s+/g, ' ')
    if (/font-family/.test(prop)) v = v.replace(/["']/g, '').replace(/\s*,\s*/g, ', ')
    return v.replace(/^0(px|em|rem|%)$/, '0')
  }

  function textOf(el) { return (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase() }


  // ===== Page-level checks (Job 9b) ==================================================================================
  // jsdom (the marker, verify-lessons) has no layout, ignores @media, and returns "var(--x)" unresolved, so the checks
  // below do not use getComputedStyle. They read the <style> text with the small parser and cascade here, which behave the
  // same in the browser iframe, the marker and verify-lessons. What it supports is listed in README "Test schema - HTML/CSS".
  var INHERITED = {
    color: 1, 'font-size': 1, 'font-family': 1, 'font-weight': 1, 'font-style': 1, 'line-height': 1, 'text-align': 1,
    'letter-spacing': 1, visibility: 1, cursor: 1, 'white-space': 1, 'list-style-type': 1, 'text-transform': 1,
    'text-indent': 1, 'color-scheme': 1, 'word-spacing': 1, direction: 1,
  }
  var BLOCK_TAGS = 'address article aside blockquote body dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr html main menu nav ol p pre section summary ul search'.split(' ')
  var NONE_TAGS = 'head link meta script style title template area datalist param noscript'.split(' ')
  var INLINE_BLOCK_TAGS = 'input button select textarea img video canvas'.split(' ')
  var UA = {
    h1: { 'font-size': '2em', 'font-weight': '700' }, h2: { 'font-size': '1.5em', 'font-weight': '700' },
    h3: { 'font-size': '1.17em', 'font-weight': '700' }, h4: { 'font-size': '1em', 'font-weight': '700' },
    h5: { 'font-size': '0.83em', 'font-weight': '700' }, h6: { 'font-size': '0.67em', 'font-weight': '700' },
    strong: { 'font-weight': '700' }, b: { 'font-weight': '700' }, th: { 'font-weight': '700' }, summary: {},
    small: { 'font-size': '0.83em' }, em: { 'font-style': 'italic' }, i: { 'font-style': 'italic' },
    a: { color: 'rgb(0, 0, 238)' }, li: { display: 'list-item' }, table: { display: 'table' },
    body: { 'margin-top': '8px', 'margin-right': '8px', 'margin-bottom': '8px', 'margin-left': '8px' },
  }
  BLOCK_TAGS.forEach(function (n) { UA[n] = UA[n] || {}; UA[n].display = 'block' })
  NONE_TAGS.forEach(function (n) { UA[n] = UA[n] || {}; UA[n].display = 'none' })
  INLINE_BLOCK_TAGS.forEach(function (n) { UA[n] = UA[n] || {}; UA[n].display = 'inline-block' })
  var INITIAL = {
    color: 'rgb(0, 0, 0)', 'background-color': 'rgba(0, 0, 0, 0)', 'background-image': 'none', 'font-size': '16px',
    'font-weight': '400', 'font-style': 'normal', 'line-height': 'normal', 'text-align': 'start', position: 'static',
    display: 'inline', 'flex-direction': 'row', 'flex-wrap': 'nowrap', 'flex-grow': '0', 'flex-shrink': '1', 'flex-basis': 'auto',
    'justify-content': 'normal', 'align-items': 'normal', 'row-gap': 'normal', 'column-gap': 'normal',
    'grid-template-columns': 'none', 'grid-template-rows': 'none', 'grid-template-areas': 'none', 'grid-area': 'auto',
    width: 'auto', height: 'auto', 'min-width': 'auto', 'max-width': 'none', 'min-height': 'auto', 'max-height': 'none',
    'box-sizing': 'content-box', 'overflow-x': 'visible', 'overflow-y': 'visible', opacity: '1', visibility: 'visible',
    'animation-name': 'none', 'animation-duration': '0s', 'animation-iteration-count': '1', 'transition-property': 'all',
    'transition-duration': '0s', 'transition-timing-function': 'ease', 'text-decoration-line': 'none', 'object-fit': 'fill',
    'aspect-ratio': 'auto', 'container-type': 'normal', 'container-name': 'none', 'color-scheme': 'normal',
    'scroll-behavior': 'auto', filter: 'none', 'align-self': 'auto', 'justify-self': 'auto', 'justify-items': 'normal', 'grid-auto-rows': 'auto', 'grid-auto-flow': 'row', 'grid-column': 'auto', 'grid-row': 'auto', 'animation-delay': '0s', 'content-visibility': 'visible', 'text-align-last': 'auto', 'text-transform': 'none', 'white-space': 'normal', 'z-index': 'auto', transform: 'none',
    'border-top-width': '0px', 'border-right-width': '0px', 'border-bottom-width': '0px', 'border-left-width': '0px',
    'outline-width': '0px', 'outline-style': 'none', 'outline-offset': '0px', 'transform': 'none', 'box-shadow': 'none',
    'border-top-style': 'none', 'border-right-style': 'none', 'border-bottom-style': 'none', 'border-left-style': 'none',
    'margin-top': '0px', 'margin-right': '0px', 'margin-bottom': '0px', 'margin-left': '0px',
    'padding-top': '0px', 'padding-right': '0px', 'padding-bottom': '0px', 'padding-left': '0px',
    top: 'auto', right: 'auto', bottom: 'auto', left: 'auto', 'border-radius': '0px', 'list-style-type': 'disc',
  }
  var BORDER_STYLES = ['none', 'hidden', 'dotted', 'dashed', 'solid', 'double', 'groove', 'ridge', 'inset', 'outset']
  var SIDES = ['top', 'right', 'bottom', 'left']
  var MORE_NAMED = { rebeccapurple: [102, 51, 153], darkorange: [255, 140, 0], steelblue: [70, 130, 180], slategray: [112, 128, 144], dimgray: [105, 105, 105], midnightblue: [25, 25, 112], seagreen: [46, 139, 87], firebrick: [178, 34, 34], forestgreen: [34, 139, 34], dodgerblue: [30, 144, 255], orchid: [218, 112, 214], plum: [221, 160, 221], peru: [205, 133, 63], sienna: [160, 82, 45], wheat: [245, 222, 179], linen: [250, 240, 230], mintcream: [245, 255, 250], honeydew: [240, 255, 240], snow: [255, 250, 250], gainsboro: [220, 220, 220], darkslategray: [47, 79, 79], cornflowerblue: [100, 149, 237] }

  function stripComments(s) { return String(s).replace(/\/\*[\s\S]*?\*\//g, '') }

  // Split at a separator character outside (), [], {} and quotes.
  function splitTop(s, sep) {
    var out = [], depth = 0, q = null, cur = ''
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i)
      if (q) { cur += c; if (c === '\\') { cur += s.charAt(++i) } else if (c === q) q = null; continue }
      if (c === '"' || c === "'") { q = c; cur += c; continue }
      if (c === '(' || c === '[' || c === '{') depth++
      else if (c === ')' || c === ']' || c === '}') depth--
      if (depth <= 0 && (sep === ' ' ? /\s/.test(c) : c === sep)) { out.push(cur); cur = ''; continue }
      cur += c
    }
    out.push(cur)
    return sep === ' ' ? out.filter(function (x) { return x !== '' }) : out
  }

  function findClose(s, i) {
    var depth = 0, q = null
    for (var k = i; k < s.length; k++) {
      var c = s.charAt(k)
      if (q) { if (c === '\\') k++; else if (c === q) q = null; continue }
      if (c === '"' || c === "'") q = c
      else if (c === '{') depth++
      else if (c === '}') { depth--; if (depth === 0) return k }
    }
    return s.length
  }

  function parseDecls(body) {
    var out = []
    splitTop(body, ';').forEach(function (piece) {
      if (piece.indexOf('{') !== -1) return // nested rules (CSS nesting) are not supported
      var i = piece.indexOf(':')
      if (i < 1) return
      var prop = piece.slice(0, i).trim()
      if (prop.indexOf('--') !== 0) prop = prop.toLowerCase()
      var value = piece.slice(i + 1).trim()
      var imp = /\s*!important\s*$/i.test(value)
      if (imp) value = value.replace(/\s*!important\s*$/i, '')
      if (prop && value !== '') out.push({ prop: prop, value: value, important: imp })
    })
    return out
  }

  function parseRules(text) {
    var out = [], i = 0
    while (i < text.length) {
      var j = i, depth = 0, q = null, end = -1, kind = ''
      for (; j < text.length; j++) {
        var c = text.charAt(j)
        if (q) { if (c === '\\') j++; else if (c === q) q = null; continue }
        if (c === '"' || c === "'") q = c
        else if (c === '(' || c === '[') depth++
        else if (c === ')' || c === ']') depth--
        else if (depth <= 0 && (c === '{' || c === ';')) { kind = c; end = j; break }
      }
      if (end < 0) break
      var prelude = text.slice(i, end).trim()
      if (kind === ';') { i = end + 1; continue }
      var close = findClose(text, end)
      var body = text.slice(end + 1, close)
      i = close + 1
      if (!prelude) continue
      if (prelude.charAt(0) === '@') {
        var m = /^@([\w-]+)\s*([\s\S]*)$/.exec(prelude)
        var name = m ? m[1].toLowerCase() : ''
        var cond = m ? m[2].trim() : ''
        if (name === 'media' || name === 'container' || name === 'supports' || name === 'layer') out.push({ type: name, cond: cond, rules: parseRules(body) })
        else if (name === 'keyframes' || name === '-webkit-keyframes') out.push({ type: 'keyframes', name: cond })
        else out.push({ type: 'other', name: name })
      } else {
        out.push({ type: 'style', selectors: splitTop(prelude, ',').map(function (s) { return s.trim() }).filter(Boolean), decls: parseDecls(body) })
      }
    }
    return out
  }

  // Selector specificity as one number (ids * 1e6 + classes * 1e3 + types), additive.
  function specificity(sel) {
    var n = 0
    var s = sel.replace(/"[^"]*"|'[^']*'/g, '""')
    var fn = /:(where|is|not|has|matches)\(/
    var m
    while ((m = fn.exec(s))) {
      var open = m.index + m[0].length - 1
      var depth = 0, k = open
      for (; k < s.length; k++) { if (s.charAt(k) === '(') depth++; else if (s.charAt(k) === ')') { depth--; if (depth === 0) break } }
      var inner = s.slice(open + 1, k)
      if (m[1] !== 'where') {
        var best = 0
        splitTop(inner, ',').forEach(function (part) { best = Math.max(best, specificity(part.trim())) })
        n += best
      }
      s = s.slice(0, m.index) + s.slice(k + 1)
    }
    s = s.replace(/\[[^\]]*\]/g, function () { n += 1000; return '' })
    s = s.replace(/::[\w-]+(\([^)]*\))?/g, function () { n += 1; return '' })
    s = s.replace(/:[\w-]+(\([^)]*\))?/g, function () { n += 1000; return '' })
    s = s.replace(/#[\w-]+/g, function () { n += 1000000; return '' })
    s = s.replace(/\.[\w-]+/g, function () { n += 1000; return '' })
    s.split(/[\s>+~]+/).forEach(function (part) { if (/^[a-zA-Z]/.test(part)) n += 1 })
    return n
  }

  // ---- values: lengths, colours, math ----
  function fmtNum(n) { return String(Math.round(n * 1000) / 1000) }

  function parseColor(v) {
    v = String(v == null ? '' : v).trim().toLowerCase()
    if (v === 'transparent') return [0, 0, 0, 0]
    var c = NAMED[v] || MORE_NAMED[v]
    var m
    if (c) return [c[0], c[1], c[2], 1]
    if ((m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v))) {
      var h = m[1].length <= 4 ? m[1].replace(/./g, '$&$&') : m[1]
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1]
    }
    if ((m = /^(rgba?|hsla?)\(([^)]+)\)$/.exec(v))) {
      var p = m[2].split(/[\s,\/]+/).filter(Boolean)
      if (p.length < 3) return null
      var a = p.length > 3 ? (/%$/.test(p[3]) ? parseFloat(p[3]) / 100 : parseFloat(p[3])) : 1
      if (m[1].charAt(0) === 'r') {
        var rgb = p.slice(0, 3).map(function (x) { return /%$/.test(x) ? parseFloat(x) * 2.55 : parseFloat(x) })
        if (rgb.some(isNaN)) return null
        return [Math.round(rgb[0]), Math.round(rgb[1]), Math.round(rgb[2]), a]
      }
      var hh = ((parseFloat(p[0]) % 360) + 360) % 360, ss = parseFloat(p[1]) / 100, ll = parseFloat(p[2]) / 100
      if (isNaN(hh + ss + ll)) return null
      var k = function (n) { return (n + hh / 30) % 12 }
      var aa = ss * Math.min(ll, 1 - ll)
      var f = function (n) { return ll - aa * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))) }
      return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255), a]
    }
    return null
  }

  function colorText(c) {
    return c[3] >= 1 ? 'rgb(' + c[0] + ', ' + c[1] + ', ' + c[2] + ')' : 'rgba(' + c[0] + ', ' + c[1] + ', ' + c[2] + ', ' + fmtNum(c[3]) + ')'
  }

  function luminance(c) {
    var f = function (x) { x = x / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) }
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
  }

  function contrastRatio(a, b) {
    var la = luminance(a), lb = luminance(b)
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
  }

  function over(top, bottom) {
    var a = top[3]
    return [Math.round(top[0] * a + bottom[0] * (1 - a)), Math.round(top[1] * a + bottom[1] * (1 - a)), Math.round(top[2] * a + bottom[2] * (1 - a)), 1]
  }

  var ABS_UNITS = { px: 1, pt: 96 / 72, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6 }

  // Evaluates calc() / min() / max() / clamp() to px (or a bare number). Returns null when it cannot (percentages, unknown units).
  function evalMath(src, unitPx) {
    var pos = 0
    function ws() { while (pos < src.length && /\s/.test(src.charAt(pos))) pos++ }
    function num() {
      var m = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?([a-z%]*)/i.exec(src.slice(pos))
      if (!m) throw new Error('number')
      pos += m[0].length
      var n = parseFloat(m[0]), unit = m[3].toLowerCase()
      if (unit === '') return { n: n, px: false }
      var px = unitPx(unit)
      if (px == null) throw new Error('unit')
      return { n: n * px, px: true }
    }
    function args() {
      var list = [expr()]
      ws()
      while (src.charAt(pos) === ',') { pos++; list.push(expr()); ws() }
      if (src.charAt(pos) !== ')') throw new Error(')')
      pos++
      return list
    }
    function same(a, b) { if (a.px !== b.px) throw new Error('mixed'); return a.px }
    function factor() {
      ws()
      var c = src.charAt(pos)
      if (c === '(') { pos++; var v = expr(); ws(); if (src.charAt(pos) !== ')') throw new Error(')'); pos++; return v }
      var m = /^(calc|min|max|clamp)\(/i.exec(src.slice(pos))
      if (m) {
        pos += m[0].length
        var list = args()
        var fnName = m[1].toLowerCase()
        if (fnName === 'calc') return list[0]
        if (fnName === 'clamp') {
          if (list.length !== 3) throw new Error('clamp')
          same(list[0], list[1]); same(list[1], list[2])
          return { n: Math.max(list[0].n, Math.min(list[1].n, list[2].n)), px: list[0].px }
        }
        list.forEach(function (x) { same(list[0], x) })
        var ns = list.map(function (x) { return x.n })
        return { n: fnName === 'min' ? Math.min.apply(null, ns) : Math.max.apply(null, ns), px: list[0].px }
      }
      return num()
    }
    function term() {
      var left = factor()
      for (;;) {
        ws()
        var op = src.charAt(pos)
        if (op !== '*' && op !== '/') return left
        pos++
        var right = factor()
        if (op === '*') {
          if (left.px && right.px) throw new Error('px*px')
          left = { n: left.n * right.n, px: left.px || right.px }
        } else {
          if (right.px) throw new Error('/px')
          left = { n: left.n / right.n, px: left.px }
        }
      }
    }
    function expr() {
      var left = term()
      for (;;) {
        ws()
        var op = src.charAt(pos)
        if (op !== '+' && op !== '-') return left
        pos++
        var right = term()
        same(left, right)
        left = { n: op === '+' ? left.n + right.n : left.n - right.n, px: left.px }
      }
    }
    try {
      var r = expr()
      ws()
      if (pos !== src.length) return null
      return r.px ? fmtNum(r.n) + 'px' : fmtNum(r.n)
    } catch (e) { return null }
  }

  // ---- media / container conditions ----
  function lenPx(s) {
    var m = /^\s*(-?[\d.]+)(px|em|rem)?\s*$/i.exec(s)
    if (!m) return null
    var n = parseFloat(m[1]), u = (m[2] || 'px').toLowerCase()
    return u === 'px' ? n : n * 16
  }

  function evalFeature(inner, ctx, width, height) {
    var m = /^\s*([a-z-]+)\s*(?::\s*([^)]*?))?\s*$/i.exec(inner)
    if (m && inner.indexOf('<') === -1 && inner.indexOf('>') === -1 && inner.indexOf('=') === -1) {
      var name = m[1].toLowerCase(), val = (m[2] || '').trim().toLowerCase(), n
      if (name === 'min-width' || name === 'min-inline-size') { n = lenPx(val); return n != null && width >= n }
      if (name === 'max-width' || name === 'max-inline-size') { n = lenPx(val); return n != null && width <= n }
      if (name === 'width' || name === 'inline-size') { n = lenPx(val); return val === '' ? width > 0 : n != null && width === n }
      if (name === 'min-height' || name === 'min-block-size') { n = lenPx(val); return n != null && height >= n }
      if (name === 'max-height' || name === 'max-block-size') { n = lenPx(val); return n != null && height <= n }
      if (name === 'height' || name === 'block-size') { n = lenPx(val); return val === '' ? height > 0 : n != null && height === n }
      if (name === 'orientation') return val === (width > height ? 'landscape' : 'portrait') // portrait when height >= width, as browsers do
      if (val === '' && name === 'prefers-reduced-motion') return ctx.reducedMotion
      if (val === '' && (name === 'prefers-color-scheme' || name === 'hover' || name === 'any-hover')) return true
      if (name === 'prefers-color-scheme') return val === ctx.scheme
      if (name === 'prefers-reduced-motion') return val === (ctx.reducedMotion ? 'reduce' : 'no-preference')
      if (name === 'hover' || name === 'any-hover') return val === 'hover'
      if (name === 'pointer' || name === 'any-pointer') return val === 'fine'
      if (name === 'prefers-contrast') return val === 'no-preference'
      if (name === 'forced-colors') return val === 'none'
      return false
    }
    // range syntax: (width >= 600px), (400px <= width < 800px)
    var r = /^\s*([a-z-]+)\s*(<=|>=|<|>|=)\s*([^<>=]+?)\s*$/i.exec(inner)
    var dim = function (nm) { return nm === 'width' || nm === 'inline-size' ? width : nm === 'height' || nm === 'block-size' ? height : null }
    var cmp = function (a, op, b) { return op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : op === '>=' ? a >= b : a === b }
    if (r && dim(r[1].toLowerCase()) != null) { var rv = lenPx(r[3]); return rv != null && cmp(dim(r[1].toLowerCase()), r[2], rv) }
    r = /^\s*([^<>=]+?)\s*(<=|<)\s*([a-z-]+)\s*(<=|<)\s*([^<>=]+?)\s*$/i.exec(inner)
    if (r && dim(r[3].toLowerCase()) != null) {
      var lo = lenPx(r[1]), hi = lenPx(r[5])
      var d = dim(r[3].toLowerCase())
      return lo != null && hi != null && cmp(lo, r[2], d) && cmp(d, r[4], hi)
    }
    return false
  }

  function evalQuery(q, ctx, width, height) {
    q = q.trim().toLowerCase()
    if (q === '') return true
    var negate = false
    if (/^not\s/.test(q)) { negate = true; q = q.slice(4).trim() }
    q = q.replace(/^only\s+/, '')
    var ok = q.split(/\s+and\s+/).every(function (part) {
      part = part.trim()
      if (part === 'screen' || part === 'all') return true
      if (part === 'print' || part === 'speech') return false
      if (part.charAt(0) === '(' && part.charAt(part.length - 1) === ')') {
        var inner = part.slice(1, -1)
        if (/^\s*\(/.test(inner)) return evalCondition(inner, ctx, width, height)
        return evalFeature(inner, ctx, width, height)
      }
      return false
    })
    return negate ? !ok : ok
  }

  function evalCondition(cond, ctx, width, height) {
    return splitTop(cond, ',').some(function (q) {
      var ors = q.split(/\s+or\s+/)
      if (ors.length > 1) return ors.some(function (x) { return evalQuery(x, ctx, width, height) })
      return evalQuery(q, ctx, width, height)
    })
  }

  function mediaMatches(cond, ctx) { return evalCondition(cond, ctx, ctx.width, ctx.height) }

  function containerMatches(cond, ctx) {
    cond = cond.replace(/^[a-zA-Z_][\w-]*\s+(?=\()/, '') // an optional container name
    return evalCondition(cond, ctx, ctx.container != null ? ctx.container : ctx.width, ctx.height)
  }

  function supportsMatches(cond) { return !/^\s*not\b/i.test(cond) }

  // ---- shorthands -> longhands ----
  function box4(v) {
    var p = splitTop(v, ' ')
    if (p.length === 1) return [p[0], p[0], p[0], p[0]]
    if (p.length === 2) return [p[0], p[1], p[0], p[1]]
    if (p.length === 3) return [p[0], p[1], p[2], p[1]]
    return [p[0], p[1], p[2], p[3]]
  }
  function isLen(tok) { return /^[+-]?(\d+\.?\d*|\.\d+)[a-z%]*$|^(thin|medium|thick)$|^(calc|min|max|clamp)\(/i.test(tok) }

  function expandDecl(d) {
    var p = d.prop, v = d.value, out = [], t
    function put(prop, value) { out.push({ prop: prop, value: value, important: d.important }) }
    if (/^(var\(|inherit$|initial$|unset$)/i.test(v) && splitTop(v, ' ').length === 1 && /^(margin|padding|gap|grid-gap|inset|overflow)$/.test(p)) {
      // one keyword or var() for the whole shorthand: every longhand gets it
      var longs = p === 'margin' || p === 'padding' ? SIDES.map(function (s) { return p + '-' + s }) : p === 'inset' ? SIDES : p === 'overflow' ? ['overflow-x', 'overflow-y'] : ['row-gap', 'column-gap']
      longs.forEach(function (l) { put(l, v) })
      return out
    }
    if (p === 'margin' || p === 'padding') {
      t = box4(v)
      SIDES.forEach(function (s, i) { put(p + '-' + s, t[i]) })
    } else if (p === 'margin-inline' || p === 'padding-inline' || p === 'margin-block' || p === 'padding-block') {
      var base = p.split('-')[0], sides = p.slice(-6) === 'inline' ? ['left', 'right'] : ['top', 'bottom']
      t = splitTop(v, ' ')
      put(base + '-' + sides[0], t[0]); put(base + '-' + sides[1], t.length > 1 ? t[1] : t[0])
    } else if (p === 'inset') {
      t = box4(v)
      SIDES.forEach(function (s, i) { put(s, t[i]) })
    } else if (p === 'gap' || p === 'grid-gap') {
      t = splitTop(v, ' ')
      put('row-gap', t[0]); put('column-gap', t.length > 1 ? t[1] : t[0])
    } else if (p === 'grid-row-gap') put('row-gap', v)
    else if (p === 'grid-column-gap') put('column-gap', v)
    else if (p === 'overflow') {
      t = splitTop(v, ' ')
      put('overflow-x', t[0]); put('overflow-y', t.length > 1 ? t[1] : t[0])
    } else if (p === 'flex-flow') {
      splitTop(v, ' ').forEach(function (tok) { if (/wrap/.test(tok)) put('flex-wrap', tok); else put('flex-direction', tok) })
    } else if (p === 'flex') {
      var f = v.trim().toLowerCase()
      if (f === 'none') { put('flex-grow', '0'); put('flex-shrink', '0'); put('flex-basis', 'auto') }
      else if (f === 'auto') { put('flex-grow', '1'); put('flex-shrink', '1'); put('flex-basis', 'auto') }
      else {
        var nums = [], basis = '0%'
        splitTop(v, ' ').forEach(function (tok) { if (/^[\d.]+$/.test(tok)) nums.push(tok); else basis = tok })
        put('flex-grow', nums.length ? nums[0] : '1'); put('flex-shrink', nums.length > 1 ? nums[1] : '1'); put('flex-basis', basis)
      }
    } else if (p === 'border-width' || p === 'border-style' || p === 'border-color') {
      var kind = p.slice(7)
      t = box4(v)
      SIDES.forEach(function (s, i) { put('border-' + s + '-' + kind, t[i]) })
    } else if (p === 'place-items' || p === 'place-content' || p === 'place-self') {
      t = splitTop(v, ' ')
      var pl = p.slice(6)
      put('align-' + pl, t[0]); put('justify-' + pl, t.length > 1 ? t[1] : t[0])
    } else if (p === 'container') {
      t = v.split('/')
      put('container-name', t[0].trim()); put('container-type', t.length > 1 ? t[1].trim() : 'normal')
    } else if (p === 'border-radius') {
      t = splitTop(v.split('/')[0], ' ')
      var cr = box4(t.join(' '))
      put('border-radius', v)
      ;['top-left', 'top-right', 'bottom-right', 'bottom-left'].forEach(function (c, i) { put('border-' + c + '-radius', cr[i]) })
    } else if (p === 'list-style') {
      var lt = 'disc'
      splitTop(v, ' ').forEach(function (tok) { if (!/^(inside|outside|url\()/i.test(tok)) lt = tok })
      put('list-style-type', lt)
    } else if (p === 'outline') {
      var ow = 'medium', os = 'none', oc = 'currentcolor'
      splitTop(v, ' ').forEach(function (tok) {
        if (BORDER_STYLES.indexOf(tok.toLowerCase()) !== -1) os = tok
        else if (isLen(tok)) ow = tok
        else oc = tok
      })
      put('outline-width', os.toLowerCase() === 'none' ? '0' : ow); put('outline-style', os); put('outline-color', oc)
    } else if (p === 'border' || /^border-(top|right|bottom|left)$/.test(p)) {
      var width = 'medium', style = 'none', color = 'currentcolor'
      splitTop(v, ' ').forEach(function (tok) {
        if (BORDER_STYLES.indexOf(tok.toLowerCase()) !== -1) style = tok
        else if (isLen(tok)) width = tok
        else color = tok
      })
      var which = p === 'border' ? SIDES : [p.slice(7)]
      which.forEach(function (s) {
        put('border-' + s + '-width', style.toLowerCase() === 'none' || style.toLowerCase() === 'hidden' ? '0' : width)
        put('border-' + s + '-style', style); put('border-' + s + '-color', color)
      })
    } else if (p === 'background') {
      var bg = 'transparent', img = 'none'
      splitTop(v, ' ').forEach(function (tok) {
        if (/^(url|linear-gradient|radial-gradient|conic-gradient|repeating-)/i.test(tok)) img = tok
        else if (parseColor(tok)) bg = tok
        else if (/^currentcolor$/i.test(tok)) bg = tok
      })
      put('background-color', bg); put('background-image', img)
    } else if (p === 'animation') {
      var KW = /^(infinite|alternate|alternate-reverse|reverse|normal|forwards|backwards|both|running|paused|ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end|steps\(.*|cubic-bezier\(.*|[\d.]+m?s|[\d.]+)$/i
      var name = 'none', dur = '0s', count = '1'
      splitTop(v.split(',')[0], ' ').forEach(function (tok) {
        if (/^[\d.]+m?s$/i.test(tok)) { if (dur === '0s') dur = tok }
        else if (tok.toLowerCase() === 'infinite') count = 'infinite'
        else if (/^[\d.]+$/.test(tok)) count = tok
        else if (!KW.test(tok)) name = tok
        else if (tok.toLowerCase() === 'none') name = 'none'
      })
      put('animation-name', name); put('animation-duration', dur); put('animation-iteration-count', count)
    } else if (p === 'transition') {
      var prop2 = 'all', dur2 = '0s'
      splitTop(v.split(',')[0], ' ').forEach(function (tok) {
        if (/^-?[\d.]+m?s$/i.test(tok)) { if (dur2 === '0s') dur2 = tok }
        else if (/^[a-z-]+$/i.test(tok) && !/^(ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end|allow-discrete)$/i.test(tok)) prop2 = tok
        else if (tok.toLowerCase() === 'none') prop2 = 'none'
      })
      put('transition-property', prop2); put('transition-duration', dur2)
    } else put(p, v)
    return out
  }

  // ---- the engine: one per (page, conditions) ----
  function makeEngine(doc, ctx) {
    var cssText = Array.prototype.map.call(doc.querySelectorAll('style'), function (s) { return s.textContent }).join('\n')
    var parsed = parseRules(stripComments(cssText))
    var entries = []
    var keyframes = []
    ;(function flatten(rules) {
      rules.forEach(function (r) {
        if (r.type === 'style') {
          var decls = []
          r.decls.forEach(function (d) { expandDecl(d).forEach(function (x) { decls.push(x) }) })
          entries.push({ sels: r.selectors.map(function (s) { return { text: s, spec: specificity(s) } }), decls: decls })
        } else if (r.type === 'media') { if (mediaMatches(r.cond, ctx)) flatten(r.rules) }
        else if (r.type === 'container') { if (containerMatches(r.cond, ctx)) flatten(r.rules) }
        else if (r.type === 'supports') { if (supportsMatches(r.cond)) flatten(r.rules) }
        else if (r.type === 'layer') flatten(r.rules)
        else if (r.type === 'keyframes') keyframes.push(r.name)
      })
    })(parsed)

    var matchCache = [], matchEls = [], computedCache = [], inlineCache = []
    function indexOf(el) { return matchEls.indexOf(el) }
    function slot(el) {
      var i = indexOf(el)
      if (i === -1) { matchEls.push(el); i = matchEls.length - 1; matchCache[i] = null; computedCache[i] = {} }
      return i
    }
    // :hover, :focus, :focus-visible, :focus-within and :active are only true for the states a test sets up (data-cl-* marks), never for a real pointer.
    function matches(el, sel) {
      try { return el.matches(sel.replace(/:(hover|focus-visible|focus-within|focus|active)\b/g, '[data-cl-$1]')) } catch (e) { return false }
    }

    function matched(el) {
      var i = slot(el)
      if (matchCache[i]) return matchCache[i]
      var list = []
      entries.forEach(function (e, n) {
        var spec = -1
        e.sels.forEach(function (s) { if (s.spec > spec && matches(el, s.text)) spec = s.spec })
        if (spec >= 0) list.push({ decls: e.decls, spec: spec, order: n })
      })
      var style = el.getAttribute && el.getAttribute('style')
      if (style) {
        var inl = []
        parseDecls(stripComments(style)).forEach(function (d) { expandDecl(d).forEach(function (x) { inl.push(x) }) })
        list.push({ decls: inl, spec: 1e9, order: entries.length })
      }
      matchCache[i] = list
      return list
    }

    function declared(el, prop) {
      var best = null
      matched(el).forEach(function (m) {
        m.decls.forEach(function (d, k) {
          if (d.prop !== prop) return
          var c = { value: d.value, imp: d.important ? 1 : 0, spec: m.spec, order: m.order * 10000 + k }
          if (!best || c.imp > best.imp || (c.imp === best.imp && (c.spec > best.spec || (c.spec === best.spec && c.order > best.order)))) best = c
        })
      })
      if (best) return best.value
      var tag = el.tagName ? el.tagName.toLowerCase() : ''
      if (prop === 'display' && el.hasAttribute && (el.hasAttribute('hidden') || el.hasAttribute('popover') || (tag === 'dialog' && !el.hasAttribute('open')))) return 'none'
      if (UA[tag] && UA[tag][prop] !== undefined) return UA[tag][prop]
      return null
    }

    function substitute(el, str, depth) {
      var guard = 0
      var s = str
      while (s.indexOf('var(') !== -1 && guard++ < 20) {
        var at = s.indexOf('var(')
        var level = 0, k = at + 3
        for (; k < s.length; k++) { if (s.charAt(k) === '(') level++; else if (s.charAt(k) === ')') { level--; if (level === 0) break } }
        var inner = s.slice(at + 4, k)
        var parts = splitTop(inner, ',')
        var name = parts[0].trim()
        var fallback = parts.length > 1 ? parts.slice(1).join(',').trim() : null
        var got = depth > 8 ? undefined : computed(el, name, depth + 1)
        var rep = got !== undefined && got !== '' ? got : fallback
        if (rep == null) return null
        s = s.slice(0, at) + rep + s.slice(k + 1)
      }
      return s
    }

    function initial(el, prop) {
      if (prop.indexOf('--') === 0) return undefined
      return INITIAL[prop] !== undefined ? INITIAL[prop] : ''
    }

    function computed(el, prop, depth) {
      depth = depth || 0
      var i = slot(el)
      var cache = computedCache[i]
      if (Object.prototype.hasOwnProperty.call(cache, prop)) return cache[prop]
      cache[prop] = undefined // cycle guard
      var parent = el.parentElement
      var raw = declared(el, prop)
      var result
      var custom = prop.indexOf('--') === 0
      if (raw === null) {
        result = (custom || INHERITED[prop]) && parent ? computed(parent, prop, depth) : initialFor(el, prop)
      } else {
        var sub = substitute(el, raw, depth)
        var low = sub == null ? '' : sub.trim().toLowerCase()
        if (sub == null || low === 'unset' || low === 'revert') result = (custom || INHERITED[prop]) && parent ? computed(parent, prop, depth) : initialFor(el, prop)
        else if (low === 'inherit') result = parent ? computed(parent, prop, depth) : initialFor(el, prop)
        else if (low === 'initial') result = initialFor(el, prop)
        else result = custom ? sub.trim() : finalize(el, prop, sub.trim())
      }
      cache[prop] = result
      return result
    }

    function initialFor(el, prop) {
      var tag = el.tagName ? el.tagName.toLowerCase() : ''
      if (prop === 'display' && UA[tag] && UA[tag].display) return UA[tag].display
      return initial(el, prop)
    }

    function fontPx(el) { return parseFloat(computed(el, 'font-size')) || 16 }

    function unitPxFor(el, prop) {
      return function (unit) {
        if (ABS_UNITS[unit] != null) return ABS_UNITS[unit]
        if (unit === 'em') return prop === 'font-size' ? (el.parentElement ? fontPx(el.parentElement) : 16) : fontPx(el)
        if (unit === 'rem') return el.ownerDocument.documentElement === el && prop === 'font-size' ? 16 : fontPx(el.ownerDocument.documentElement)
        if (unit === 'vw') return ctx.width / 100
        if (unit === 'vh') return ctx.height / 100
        if (unit === 'vmin') return Math.min(ctx.width, ctx.height) / 100
        if (unit === 'vmax') return Math.max(ctx.width, ctx.height) / 100
        if (unit === '%' && prop === 'font-size') return (el.parentElement ? fontPx(el.parentElement) : 16) / 100
        return null
      }
    }

    var COLORISH = /color|^background$|^fill$|^stroke$|shadow|^outline$/
    var LENGTHY = /margin|padding|width|height|gap|^top$|^right$|^bottom$|^left$|radius|size|spacing|inset|offset|indent/

    function finalize(el, prop, text) {
      text = text.replace(/\s+/g, ' ').trim()
      if (prop === 'font-family') return text.replace(/["']/g, '').replace(/\s*,\s*/g, ', ')
      if (prop === 'font-weight') { if (text === 'bold') return '700'; if (text === 'normal') return '400'; return text }
      if (prop === 'font-size') {
        var keyword = { 'xx-small': 9, 'x-small': 10, small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32 }[text.toLowerCase()]
        if (keyword) return keyword + 'px'
      }
      var unitPx = unitPxFor(el, prop)
      var tokens = splitTop(text, ' ').map(function (tok) {
        var low = tok.toLowerCase()
        if (/^(calc|min|max|clamp)\(/.test(low)) { var r = evalMath(tok, unitPx); return r == null ? tok : r }
        var m = /^([+-]?(?:\d+\.?\d*|\.\d+))([a-z%]+)$/i.exec(tok)
        if (m && !/^(fr|deg|s|ms|turn|rad|grad)$/i.test(m[2]) && m[2].toLowerCase() !== 'x' && prop !== 'font-family') {
          var px = unitPx(m[2].toLowerCase())
          if (px != null) return fmtNum(parseFloat(m[1]) * px) + 'px'
        }
        if (tok === '0' && LENGTHY.test(prop)) return '0px'
        if (low === 'currentcolor' && COLORISH.test(prop)) return colorText(parseColor(computed(el, 'color')) || [0, 0, 0, 1])
        if (COLORISH.test(prop)) { var c = parseColor(tok); if (c) return colorText(c) }
        return tok
      })
      return tokens.join(' ').replace(/\s*,\s*/g, ', ')
    }

    return {
      computed: function (el, prop) { return computed(el, prop) },
      finalize: finalize,
      keyframes: keyframes,
      fontPx: fontPx,
    }
  }

  var CTX_DEFAULT = { width: 1024, height: 768, scheme: 'light', reducedMotion: false, container: null }
  function ctxOf(t) {
    var a = t.at || {}
    return {
      width: a.width != null ? a.width : CTX_DEFAULT.width,
      height: a.height != null ? a.height : CTX_DEFAULT.height,
      scheme: a.scheme || 'light',
      reducedMotion: !!a.reducedMotion,
      container: a.container != null ? a.container : null,
    }
  }

  // ---- individual checks ----
  function ownText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.nodeValue)) return true
    return false
  }

  function hidden(eng, el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) if (eng.computed(e, 'display') === 'none' || eng.computed(e, 'visibility') === 'hidden') return true
    return false
  }

  function backdrop(eng, el) {
    var layers = []
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      var img = eng.computed(e, 'background-image')
      if (img && img !== 'none') return null // a picture or gradient: the colour behind the text cannot be measured
      var c = parseColor(eng.computed(e, 'background-color')) || [0, 0, 0, 0]
      if (c[3] > 0) layers.push(c)
      if (c[3] >= 1) break
    }
    var base = [255, 255, 255, 1]
    for (var i = layers.length - 1; i >= 0; i--) base = over(layers[i], base)
    return base
  }

  function contrastOf(eng, el) {
    var bg = backdrop(eng, el)
    if (!bg) return null
    var fg = parseColor(eng.computed(el, 'color')) || [0, 0, 0, 1]
    if (fg[3] < 1) fg = over(fg, bg)
    return contrastRatio(fg, bg)
  }

  function checkContrast(eng, els, spec) {
    var min = typeof spec === 'number' ? spec : spec.min
    var seen = []
    els.forEach(function (el) {
      if (ownText(el)) seen.push(el)
      Array.prototype.forEach.call(el.querySelectorAll('*'), function (d) { if (ownText(d) && seen.indexOf(d) === -1) seen.push(d) })
    })
    seen = seen.filter(function (el) { return !hidden(eng, el) && !/^(script|style|title|option)$/i.test(el.tagName) })
    if (!seen.length) return false
    return seen.every(function (el) { var r = contrastOf(eng, el); return r != null && r >= min })
  }

  function checkComputed(eng, els, spec) {
    return els.every(function (el) {
      var got = String(eng.computed(el, spec.property) == null ? '' : eng.computed(el, spec.property))
      var low = got.toLowerCase()
      // a custom property is compared as written (var(--space) is "1rem", not 16px)
      var want = function (v) { return spec.property.indexOf('--') === 0 ? String(v).replace(/\s+/g, ' ').trim().toLowerCase() : eng.finalize(el, spec.property, String(v)).toLowerCase() }
      if (spec.value !== undefined && low !== want(spec.value)) return false
      if (spec.oneOf !== undefined && !spec.oneOf.some(function (v) { return low === want(v) })) return false
      if (spec.includes !== undefined && [].concat(spec.includes).some(function (s) { return low.indexOf(String(s).toLowerCase()) === -1 })) return false
      if (spec.pattern !== undefined && !new RegExp(spec.pattern, 'i').test(got)) return false
      if (spec.min !== undefined || spec.max !== undefined) {
        var n = parseFloat(got)
        if (isNaN(n)) return false
        if (spec.min !== undefined && n < spec.min) return false
        if (spec.max !== undefined && n > spec.max) return false
      }
      return true
    })
  }

  function px(v) { return /^-?[\d.]+px$/.test(v || '') ? parseFloat(v) : null }

  // Rule-based, not layout: no element has a fixed pixel width (padding and border included) wider than the screen.
  function checkNoHorizontalScroll(eng, ctx) {
    var width = ctx.width
    var all = Array.prototype.slice.call(eng.doc.querySelectorAll('body *'))
    all.push(eng.doc.body)
    return all.every(function (el) {
      if (hidden(eng, el)) return true
      for (var a = el.parentElement; a && a !== eng.doc.body; a = a.parentElement) {
        var ox = eng.computed(a, 'overflow-x')
        if (ox && ox !== 'visible') return true // scrolls inside its own box
      }
      var extra = 0
      if (eng.computed(el, 'box-sizing') !== 'border-box') {
        ;['padding-left', 'padding-right', 'border-left-width', 'border-right-width'].forEach(function (p) { extra += px(eng.computed(el, p)) || 0 })
      }
      var minW = px(eng.computed(el, 'min-width'))
      if (minW != null && minW + extra > width) return false
      var w = px(eng.computed(el, 'width'))
      var maxW = px(eng.computed(el, 'max-width'))
      if (/%$/.test(eng.computed(el, 'max-width') || '')) return true // capped by its container
      if (w == null && /^(img|video|canvas|iframe|svg|input|table)$/i.test(el.tagName) && eng.computed(el, 'width') === 'auto') {
        var attr = parseFloat(el.getAttribute('width'))
        if (!isNaN(attr)) w = attr
      }
      if (w != null) {
        var total = w + extra
        if (maxW != null) total = Math.min(total, maxW + extra)
        if (total > width) return false
      }
      return true
    })
  }

  function textOfNode(el) { return (el.textContent || '').replace(/\s+/g, ' ').trim() }

  function accessibleName(doc, el) {
    var al = (el.getAttribute('aria-label') || '').trim()
    if (al) return al
    var by = (el.getAttribute('aria-labelledby') || '').trim()
    if (by) {
      var txt = by.split(/\s+/).map(function (id) { var t = doc.getElementById(id); return t ? textOfNode(t) : '' }).join(' ').trim()
      if (txt) return txt
    }
    return ''
  }

  function labelled(doc, el) {
    if (accessibleName(doc, el)) return true
    if (el.id) {
      var labels = Array.prototype.slice.call(doc.querySelectorAll('label'))
      if (labels.some(function (l) { return l.getAttribute('for') === el.id && textOfNode(l) })) return true
    }
    for (var p = el.parentElement; p; p = p.parentElement) if (p.tagName.toLowerCase() === 'label' && textOfNode(p)) return true
    return false
  }

  function inScope(els, selector) {
    var out = []
    els.forEach(function (el) {
      if (el.matches(selector) && out.indexOf(el) === -1) out.push(el)
      Array.prototype.forEach.call(el.querySelectorAll(selector), function (d) { if (out.indexOf(d) === -1) out.push(d) })
    })
    return out
  }

  var LANDMARK = {
    header: function (el) { return el.tagName.toLowerCase() === 'header' && !el.closest('article, aside, main, nav, section') || el.getAttribute('role') === 'banner' },
    nav: function (el) { return el.tagName.toLowerCase() === 'nav' || el.getAttribute('role') === 'navigation' },
    main: function (el) { return el.tagName.toLowerCase() === 'main' || el.getAttribute('role') === 'main' },
    footer: function (el) { return el.tagName.toLowerCase() === 'footer' && !el.closest('article, aside, main, nav, section') || el.getAttribute('role') === 'contentinfo' },
    aside: function (el) { return el.tagName.toLowerCase() === 'aside' || el.getAttribute('role') === 'complementary' },
    search: function (el) { return el.tagName.toLowerCase() === 'search' || el.getAttribute('role') === 'search' },
  }

  var VAGUE_LINK = /^(click here|here|read more|more|link|this)$/i

  function checkA11y(doc, els, spec) {
    var rule = typeof spec === 'string' ? spec : spec.rule
    var all = Array.prototype.slice.call(doc.querySelectorAll('*'))
    if (rule === 'img-alt') {
      var imgs = inScope(els, 'img')
      return imgs.length > 0 && imgs.every(function (img) {
        if (!img.hasAttribute('alt')) return false
        if (img.getAttribute('alt').trim() !== '') return true
        return img.getAttribute('role') === 'presentation' || img.getAttribute('role') === 'none' // an empty alt is for decoration only
      })
    }
    if (rule === 'label') {
      var ctl = inScope(els, 'input, select, textarea').filter(function (c) { return !/^(hidden|submit|button|reset|image)$/i.test(c.getAttribute('type') || '') })
      return ctl.length > 0 && ctl.every(function (c) { return labelled(doc, c) })
    }
    if (rule === 'heading-order') {
      var hs = inScope(els, 'h1, h2, h3, h4, h5, h6, [role=heading][aria-level]')
      if (!hs.length) return false
      var level = function (h) { return /^h[1-6]$/i.test(h.tagName) ? +h.tagName.charAt(1) : parseInt(h.getAttribute('aria-level'), 10) }
      var prev = 0
      for (var i = 0; i < hs.length; i++) {
        var l = level(hs[i])
        if (i === 0 ? (spec.startAt === undefined ? l !== 1 : l !== spec.startAt) : l > prev + 1) return false
        prev = l
      }
      return true
    }
    if (rule === 'one-h1') return all.filter(function (e) { return e.tagName.toLowerCase() === 'h1' }).length === 1
    if (rule === 'landmarks') {
      var need = spec.has || ['main']
      return need.every(function (name) {
        var found = all.filter(function (e) { return LANDMARK[name] && LANDMARK[name](e) })
        return name === 'main' ? found.length === 1 : found.length >= 1
      })
    }
    if (rule === 'button-name' || rule === 'link-name') {
      var targets = inScope(els, rule === 'link-name' ? 'a[href]' : 'button, [role=button], summary')
      if (!targets.length) return false
      return targets.every(function (b) {
        if (accessibleName(doc, b) || textOfNode(b)) return true
        return Array.prototype.some.call(b.querySelectorAll('img[alt]'), function (im) { return im.getAttribute('alt').trim() !== '' })
      })
    }
    if (rule === 'link-text') {
      var links = inScope(els, 'a[href]')
      return links.length > 0 && links.every(function (a) { var t = accessibleName(doc, a) || textOfNode(a); return t && !VAGUE_LINK.test(t) })
    }
    if (rule === 'table') {
      var tables = inScope(els, 'table')
      return tables.length > 0 && tables.every(function (tb) {
        var ths = tb.querySelectorAll('th')
        return (tb.querySelector('caption') || accessibleName(doc, tb)) && ths.length > 0 && Array.prototype.every.call(ths, function (th) { return th.hasAttribute('scope') })
      })
    }
    if (rule === 'radio-group') {
      var radios = inScope(els, 'input[type=radio]')
      return radios.length > 0 && radios.every(function (r) {
        var g = r.closest('fieldset')
        return g && g.querySelector('legend') && textOfNode(g.querySelector('legend'))
      })
    }
    if (rule === 'no-positive-tabindex') return inScope(els, '[tabindex]').every(function (e) { return parseInt(e.getAttribute('tabindex'), 10) <= 0 })
    if (rule === 'unique-ids') {
      var seen = {}
      return all.every(function (e) { if (!e.id) return true; if (seen[e.id]) return false; seen[e.id] = 1; return true })
    }
    if (rule === 'aria-refs') {
      var refd = inScope(els, '[aria-controls], [aria-labelledby], [aria-describedby]')
      return refd.length > 0 && refd.every(function (e) {
        return ['aria-controls', 'aria-labelledby', 'aria-describedby'].every(function (a) {
          return !e.hasAttribute(a) || e.getAttribute(a).trim().split(/\s+/).every(function (id) { return doc.getElementById(id) })
        })
      })
    }
    throw new Error('unknown a11y rule ' + rule)
  }

  function checkValidity(els, cases) {
    return els.every(function (el) {
      var type = (el.getAttribute('type') || '').toLowerCase()
      var oldValue = el.value, oldChecked = el.checked
      try {
        return cases.every(function (c) {
          if (c.value !== undefined) el.value = c.value
          if (c.checked !== undefined) el.checked = c.checked
          var v = el.validity
          if (c.flag && v[c.flag] !== true) return false
          return c.valid === undefined || v.valid === c.valid
        })
      } finally {
        try { el.value = oldValue } catch (e) { /* a file input */ }
        if (type === 'checkbox' || type === 'radio') el.checked = oldChecked
      }
    })
  }

  function checkCssIncludes(doc, spec) {
    var css = stripComments(Array.prototype.map.call(doc.querySelectorAll('style'), function (s) { return s.textContent }).join('\n')).replace(/\s+/g, ' ').toLowerCase()
    return [].concat(spec).every(function (s) { return css.indexOf(String(s).replace(/\s+/g, ' ').toLowerCase()) !== -1 })
  }

  function applySetup(doc, steps) {
    var undo = []
    steps.forEach(function (s) {
      Array.prototype.forEach.call(doc.querySelectorAll(s.selector), function (el) {
        if (s.checked !== undefined) { var c = el.checked; el.checked = !!s.checked; undo.push(function () { el.checked = c }) }
        if (s.open !== undefined) {
          // A <details name="..."> group lets only one stay open in a real browser (jsdom does not); ungroup while the test runs so both agree.
          var had = el.hasAttribute('open'), group = el.getAttribute('name')
          if (group !== null) el.removeAttribute('name')
          if (s.open) el.setAttribute('open', ''); else el.removeAttribute('open')
          undo.push(function () {
            if (had) el.setAttribute('open', ''); else el.removeAttribute('open')
            if (group !== null) el.setAttribute('name', group)
          })
        }
        if (s.state !== undefined) {
          var marks = s.state === 'hover' || s.state === 'active' ? [[el, s.state]] : [[el, 'focus'], [el, 'focus-visible']]
          for (var up = el.parentElement; up; up = up.parentElement) marks.push([up, s.state === 'hover' || s.state === 'active' ? s.state : 'focus-within'])
          marks.forEach(function (m) { m[0].setAttribute('data-cl-' + m[1], ''); undo.push(function () { m[0].removeAttribute('data-cl-' + m[1]) }) })
        }
        if (s.value !== undefined) { var val = el.value; el.value = s.value; undo.push(function () { el.value = val }) }
      })
    })
    return function () { undo.reverse().forEach(function (f) { f() }) }
  }

  function evalPageKeys(t, els) {
    if (t.validity !== undefined && !checkValidity(els, t.validity)) return false
    if (t.cssIncludes !== undefined && !checkCssIncludes(doc, t.cssIncludes)) return false
    if (t.a11y !== undefined && !(Array.isArray(t.a11y) ? t.a11y : [t.a11y]).every(function (s) { return checkA11y(doc, els, s) })) return false
    if (t.computed === undefined && t.contrast === undefined && !t.noHorizontalScroll && t.keyframes === undefined) return true
    var eng = makeEngine(doc, ctxOf(t))
    eng.doc = doc
    if (t.keyframes !== undefined && !(Array.isArray(t.keyframes) ? t.keyframes : [t.keyframes]).every(function (n) { return eng.keyframes.indexOf(n) !== -1 })) return false
    if (t.computed !== undefined && !(Array.isArray(t.computed) ? t.computed : [t.computed]).every(function (s) { return checkComputed(eng, els, s) })) return false
    if (t.contrast !== undefined && !checkContrast(eng, els, t.contrast)) return false
    if (t.noHorizontalScroll && !checkNoHorizontalScroll(eng, ctxOf(t))) return false
    return true
  }

  function evalTestBasic(t) {
    var els = Array.prototype.slice.call(doc.querySelectorAll(t.selector))
    var win = doc.defaultView
    if (t.minCount !== undefined) { if (els.length < t.minCount) return false }
    else if (els.length < 1) return false
    if (t.maxCount !== undefined && els.length > t.maxCount) return false
    if (t.textIncludes !== undefined) {
      var wanted = [].concat(t.textIncludes).map(function (s) { return String(s).toLowerCase() })
      var ok = els.some(function (el) {
        var tx = textOf(el)
        return wanted.every(function (w) { return tx.indexOf(w) !== -1 })
      })
      if (!ok) return false
    }
    if (t.textMinLength !== undefined) {
      if (!els.some(function (el) { return textOf(el).length >= t.textMinLength })) return false
    }
    if (t.attribute) {
      var a = t.attribute
      var okA = els.some(function (el) {
        if (!el.hasAttribute(a.name)) return false
        var val = el.getAttribute(a.name)
        if (a.value !== undefined) return val.trim().toLowerCase() === String(a.value).toLowerCase()
        if (a.includes !== undefined) return val.toLowerCase().indexOf(String(a.includes).toLowerCase()) !== -1
        return val.trim() !== ''
      })
      if (!okA) return false
    }
    if (t.style) {
      var s = t.style
      var okS = els.every(function (el) {
        var got = win.getComputedStyle(el).getPropertyValue(s.property)
        return norm(s.property, got) === norm(s.property, s.value)
      })
      if (!okS) return false
    }
    return evalPageKeys(t, els)
  }

  // A test may first put the page into a state ("setup": tick a radio button, open a <details>), then restores it.
  function evalTest(t) {
    var undo = t.setup ? applySetup(doc, t.setup) : null
    try { return evalTestBasic(t) } finally { if (undo) undo() }
  }

  return tests.map(function (t) {
    var pass = false
    try { pass = evalTest(t) } catch (e) { pass = false }
    return { label: t.label, pass: pass, hint: pass ? null : t.hint || null }
  })
}
