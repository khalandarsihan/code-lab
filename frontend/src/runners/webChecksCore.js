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

  function evalTest(t) {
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
    return true
  }

  return tests.map(function (t) {
    var pass = false
    try { pass = evalTest(t) } catch (e) { pass = false }
    return { label: t.label, pass: pass, hint: pass ? null : t.hint || null }
  })
}
