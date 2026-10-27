// The page-level web checks (computed styles at a viewport, contrast, accessibility, validity, no horizontal scroll,
// CSS-only state) run by webChecksCore.js: in jsdom here, and the same source in the browser (see tests/web-checks-browser.spec.js).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { buildDocument } from '../../src/runners/webDocument.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const runWebTests = new Function(`${readFileSync(join(root, 'src/runners/webChecksCore.js'), 'utf8')}\nreturn runWebTests`)()

function check(code, tests) {
  const dom = new JSDOM(buildDocument({ html: '', css: '', js: '', ...code }))
  try {
    return runWebTests(dom.window.document, tests).map((r) => r.pass)
  } finally {
    dom.window.close()
  }
}
const one = (code, t) => check(code, [{ label: 't', selector: 'body', ...t }])[0]

test('computed: custom properties, fallbacks and inheritance', () => {
  const code = { html: '<div class="a"><span id="s">x</span></div>', css: ':root{--c:#336699;--gap:8px} .a{color:var(--c);margin:var(--gap)} #s{padding:var(--nope, 4px)}' }
  assert.equal(one(code, { selector: '#s', computed: { property: 'color', value: 'rgb(51, 102, 153)' } }), true)
  assert.equal(one(code, { selector: '.a', computed: { property: 'margin-left', value: '8px' } }), true)
  assert.equal(one(code, { selector: '#s', computed: { property: 'padding-top', value: '4px' } }), true)
  assert.equal(one(code, { selector: '#s', computed: { property: 'color', value: 'red' } }), false)
})

test('computed: media queries follow the stated width', () => {
  const code = { html: '<div class="row"><p>a</p></div>', css: '.row{display:flex;flex-direction:column} @media (min-width: 600px){.row{flex-direction:row}}' }
  const at = (width) => one(code, { selector: '.row', at: { width }, computed: { property: 'flex-direction', value: 'row' } })
  assert.equal(at(360), false)
  assert.equal(at(599), false)
  assert.equal(at(600), true)
  assert.equal(at(1024), true)
})

test('computed: range syntax, and, not, rem units, dark scheme and reduced motion', () => {
  const css = 'p{font-size:1rem;color:#222} @media (width >= 500px) and (width < 800px){p{font-size:1.5rem}} @media (prefers-color-scheme: dark){p{color:#eee}} @media (prefers-reduced-motion: reduce){p{animation:none}} p{animation:fade 1s infinite} @keyframes fade{from{opacity:0}to{opacity:1}}'
  const code = { html: '<p>hi</p>', css }
  assert.equal(one(code, { selector: 'p', at: { width: 600 }, computed: { property: 'font-size', value: '24px' } }), true)
  assert.equal(one(code, { selector: 'p', at: { width: 900 }, computed: { property: 'font-size', value: '16px' } }), true)
  assert.equal(one(code, { selector: 'p', at: { scheme: 'dark' }, computed: { property: 'color', value: '#eeeeee' } }), true)
  assert.equal(one(code, { selector: 'p', computed: { property: 'color', value: '#222222' } }), true)
  assert.equal(one(code, { selector: 'p', computed: { property: 'animation-name', value: 'fade' } }), true)
  assert.equal(one(code, { selector: 'p', at: { reducedMotion: true }, computed: { property: 'animation-name', value: 'fade' } }), true) // later rule wins: author put p{animation} after
  assert.equal(one(code, { selector: 'p', keyframes: 'fade' }), true)
  assert.equal(one(code, { selector: 'p', keyframes: 'other' }), false)
})

test('computed: specificity, source order and !important', () => {
  const code = { html: '<p id="x" class="k">t</p>', css: 'p{color:red} .k{color:blue} p.k{color:green} #x{color:purple} p{color:orange !important}' }
  assert.equal(one(code, { selector: 'p', computed: { property: 'color', value: 'orange' } }), true)
  const code2 = { html: '<p id="x" class="k">t</p>', css: 'p{color:red} .k{color:blue} p.k{color:green} #x{color:purple}' }
  assert.equal(one(code2, { selector: 'p', computed: { property: 'color', value: 'purple' } }), true)
})

test('computed: calc, clamp, min and max', () => {
  const code = { html: '<h1>t</h1>', css: 'h1{font-size:clamp(1.5rem, 2vw + 1rem, 3rem);margin-top:calc(1rem + 2px);width:min(500px, 100vw)}' }
  assert.equal(one(code, { selector: 'h1', at: { width: 1024 }, computed: { property: 'font-size', value: '36.48px' } }), true)
  assert.equal(one(code, { selector: 'h1', at: { width: 360 }, computed: { property: 'font-size', value: '24px' } }), true)
  assert.equal(one(code, { selector: 'h1', computed: { property: 'margin-top', value: '18px' } }), true)
  assert.equal(one(code, { selector: 'h1', at: { width: 360 }, computed: { property: 'width', value: '360px' } }), true)
})

test('computed: shorthands', () => {
  const code = { html: '<div class="b">t</div>', css: '.b{margin:0 auto;padding:4px 8px;gap:10px 20px;border:2px solid #000;flex:1;background:#fff url(x.png)} ' }
  const c = (property, value) => one(code, { selector: '.b', computed: { property, value } })
  assert.equal(c('margin-left', 'auto'), true)
  assert.equal(c('margin-top', '0px'), true)
  assert.equal(c('padding-right', '8px'), true)
  assert.equal(c('row-gap', '10px'), true)
  assert.equal(c('column-gap', '20px'), true)
  assert.equal(c('border-top-width', '2px'), true)
  assert.equal(c('flex-basis', '0%'), true)
  assert.equal(c('background-color', 'white'), true)
})

test('container queries use the stated container width', () => {
  const code = { html: '<div class="card"><p>a</p></div>', css: '.card{container-type:inline-size} p{font-size:14px} @container (min-width: 400px){p{font-size:20px}}' }
  assert.equal(one(code, { selector: 'p', at: { container: 500 }, computed: { property: 'font-size', value: '20px' } }), true)
  assert.equal(one(code, { selector: 'p', at: { container: 300 }, computed: { property: 'font-size', value: '14px' } }), true)
})

test('setup: a ticked radio shows its panel; an open details', () => {
  const code = { html: '<input type="radio" id="t1" name="t"><label for="t1">One</label><div class="panel">p</div><details><summary>S</summary><p class="d">in</p></details>', css: '.panel{display:none} #t1:checked ~ .panel{display:block} details[open] .d{color:red}' }
  assert.equal(one(code, { selector: '.panel', computed: { property: 'display', value: 'none' } }), true)
  assert.equal(one(code, { selector: '.panel', setup: [{ selector: '#t1', checked: true }], computed: { property: 'display', value: 'block' } }), true)
  assert.equal(one(code, { selector: '.panel', computed: { property: 'display', value: 'none' } }), true) // restored
  assert.equal(one(code, { selector: '.d', setup: [{ selector: 'details', open: true }], computed: { property: 'color', value: 'red' } }), true)
})

test('contrast', () => {
  const good = { html: '<p>hello</p>', css: 'body{background:#fff} p{color:#222}' }
  const bad = { html: '<p>hello</p>', css: 'body{background:#fff} p{color:#aaa}' }
  assert.equal(one(good, { selector: 'p', contrast: 4.5 }), true)
  assert.equal(one(bad, { selector: 'p', contrast: 4.5 }), false)
  assert.equal(one(bad, { selector: 'p', contrast: { min: 2 } }), true)
  const dark = { html: '<p>hello</p>', css: 'body{background:#111} p{color:#ddd}' }
  assert.equal(one(dark, { selector: 'p', contrast: 7 }), true)
  const bgImage = { html: '<p>hello</p>', css: 'body{background:linear-gradient(red,blue)} p{color:#fff}' }
  assert.equal(one(bgImage, { selector: 'p', contrast: 3 }), false) // cannot be measured, so it does not pass
  const dm = { html: '<p>hello</p>', css: 'body{background:#fff;color:#222} @media (prefers-color-scheme: dark){body{background:#111;color:#eee}}' }
  assert.equal(one(dm, { selector: 'p', contrast: 7, at: { scheme: 'dark' } }), true)
})

test('validity', () => {
  const code = { html: '<form><input id="e" type="email" required><input id="n" type="number" min="5"><input id="r" required></form>' }
  assert.equal(one(code, { selector: '#e', validity: [{ value: 'abc', valid: false, flag: 'typeMismatch' }, { value: 'a@b.co', valid: true }] }), true)
  assert.equal(one(code, { selector: '#e', validity: [{ value: '', flag: 'valueMissing' }] }), true)
  assert.equal(one(code, { selector: '#n', validity: [{ value: '3', flag: 'rangeUnderflow' }, { value: '7', valid: true }] }), true)
  assert.equal(one(code, { selector: '#n', validity: [{ value: '3', valid: true }] }), false)
  assert.equal(one({ html: '<input id="x">' }, { selector: '#x', validity: [{ value: '', valid: false }] }), false)
})

test('a11y rules', () => {
  const a = (html, rule) => one({ html }, { selector: 'body', a11y: rule })
  assert.equal(a('<img src="a.png" alt="A cat">', 'img-alt'), true)
  assert.equal(a('<img src="a.png">', 'img-alt'), false)
  assert.equal(a('<img src="a.png" alt="">', 'img-alt'), false)
  assert.equal(a('<img src="a.png" alt="" role="presentation">', 'img-alt'), true)
  assert.equal(a('<label for="n">Name</label><input id="n">', 'label'), true)
  assert.equal(a('<label>Name <input></label>', 'label'), true)
  assert.equal(a('<input placeholder="Name">', 'label'), false)
  assert.equal(a('<input aria-label="Name">', 'label'), true)
  assert.equal(a('<h1>a</h1><h2>b</h2><h3>c</h3><h2>d</h2>', 'heading-order'), true)
  assert.equal(a('<h1>a</h1><h3>c</h3>', 'heading-order'), false)
  assert.equal(a('<h2>a</h2>', 'heading-order'), false)
  assert.equal(a('<header>h</header><nav>n</nav><main>m</main><footer>f</footer>', { rule: 'landmarks', has: ['header', 'nav', 'main', 'footer'] }), true)
  assert.equal(a('<div><nav>n</nav></div>', { rule: 'landmarks', has: ['main'] }), false)
  assert.equal(a('<main></main><main></main>', { rule: 'landmarks', has: ['main'] }), false)
  assert.equal(a('<section><header>x</header></section><main></main>', { rule: 'landmarks', has: ['header'] }), false)
  assert.equal(a('<a href="#">Read more</a>', 'link-text'), false)
  assert.equal(a('<a href="#">Opening hours</a>', 'link-text'), true)
  assert.equal(a('<button></button>', 'button-name'), false)
  assert.equal(a('<button aria-label="Close">x</button>', 'button-name'), true)
  assert.equal(a('<table><caption>c</caption><tr><th scope="col">a</th></tr></table>', 'table'), true)
  assert.equal(a('<table><tr><th>a</th></tr></table>', 'table'), false)
  assert.equal(a('<input type="radio" name="a"><input type="radio" name="a">', 'radio-group'), false)
  assert.equal(a('<fieldset><legend>Size</legend><input type="radio" name="a"></fieldset>', 'radio-group'), true)
  assert.equal(a('<div id="a"></div><div id="a"></div>', 'unique-ids'), false)
  assert.equal(a('<button aria-controls="p1">x</button><div id="p1"></div>', 'aria-refs'), true)
  assert.equal(a('<button aria-controls="gone">x</button>', 'aria-refs'), false)
})

test('noHorizontalScroll is judged at the stated width', () => {
  const css = '.box{width:600px;padding:10px} @media (max-width: 599px){.box{width:auto}}'
  const code = { html: '<div class="box">x</div>', css }
  assert.equal(one(code, { noHorizontalScroll: true, at: { width: 360 } }), true)
  assert.equal(one(code, { noHorizontalScroll: true, at: { width: 1024 } }), true)
  assert.equal(one({ ...code, css: '.box{width:600px}' }, { noHorizontalScroll: true, at: { width: 360 } }), false)
  assert.equal(one({ html: '<img src="a.png" width="800" alt="">', css: '' }, { noHorizontalScroll: true, at: { width: 360 } }), false)
  assert.equal(one({ html: '<img src="a.png" width="800" alt="">', css: 'img{max-width:100%}' }, { noHorizontalScroll: true, at: { width: 360 } }), true)
  assert.equal(one({ html: '<div class="s"><div class="w">x</div></div>', css: '.s{overflow-x:auto} .w{width:900px}' }, { noHorizontalScroll: true, at: { width: 360 } }), true)
  assert.equal(one({ html: '<div class="b">x</div>', css: '.b{min-width:500px}' }, { noHorizontalScroll: true, at: { width: 360 } }), false)
})

test('cssIncludes ignores comments and spacing', () => {
  const code = { html: '<p>x</p>', css: '/* @container nope */ p{color:red} @media   (prefers-reduced-motion:reduce){p{animation:none}}' }
  assert.equal(one(code, { cssIncludes: '@media (prefers-reduced-motion:reduce)' }), true)
  assert.equal(one(code, { cssIncludes: '@container' }), false)
})

test('a malformed test never throws: it fails', () => {
  assert.equal(one({ html: '<p>x</p>' }, { selector: 'p', a11y: 'no-such-rule' }), false)
  assert.equal(one({ html: '<p>x</p>', css: 'p{color:' }, { selector: 'p', computed: { property: 'color', value: 'red' } }), false)
})

test('the existing keys behave as before', () => {
  const r = check({ html: '<h1>Hi there</h1>', css: 'h1{color:red}' }, [
    { label: 'a', selector: 'h1', exists: true },
    { label: 'b', selector: 'h1', style: { property: 'color', value: 'red' } },
    { label: 'c', selector: 'h2', exists: true },
  ])
  assert.deepEqual(r, [true, true, false])
})

test('deterministic: the same page gives the same answer every time', () => {
  const code = { html: '<p>x</p>', css: 'p{color:#abc}' }
  const t = { selector: 'p', contrast: 4.5, computed: { property: 'color', value: '#aabbcc' } }
  assert.deepEqual(new Set(Array.from({ length: 5 }, () => one(code, t))).size, 1)
})

test('setup state: hover, focus and active apply only when set up', () => {
  const code = { html: '<a class="b" href="#">x</a><div class="w"><button class="c">y</button></div>', css: '.b{color:red;transition:color .3s} .b:hover{color:blue} .c:focus-visible{outline:2px solid green} .c{outline:0}' }
  assert.equal(one(code, { selector: '.b', computed: { property: 'color', value: 'red' } }), true)
  assert.equal(one(code, { selector: '.b', setup: [{ selector: '.b', state: 'hover' }], computed: { property: 'color', value: 'blue' } }), true)
  assert.equal(one(code, { selector: '.b', computed: { property: 'color', value: 'red' } }), true) // undone
  assert.equal(one(code, { selector: '.c', computed: { property: 'outline-width', value: '0px' } }), true)
  assert.equal(one(code, { selector: '.c', setup: [{ selector: '.c', state: 'focus' }], computed: { property: 'outline-width', value: '2px' } }), true)
  assert.equal(one(code, { selector: '.b', computed: [{ property: 'transition-property', value: 'color' }, { property: 'transition-duration', max: 0.5 }] }), true)
})
