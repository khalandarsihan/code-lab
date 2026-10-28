// The web checker in a real browser (Chromium):
//  1. Fidelity: for a page with media queries, custom properties, rem/em/vw units, shorthands and the cascade, the values the checker
//     works out at 360 and 1024 px equal what Chromium's own getComputedStyle says.
//  2. Parity: the checker gives the same answers inside Chromium as in jsdom (what the marker and verify-lessons use).
//  3. The generated page's Content-Security-Policy stops remote images and fonts.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { buildDocument } from '../src/runners/webDocument.js'

const { JSDOM } = createRequire(import.meta.url)('jsdom') // (not `import`: Playwright's loader cannot link jsdom)
const source = readFileSync(join(import.meta.dirname, '..', 'src', 'runners', 'webChecksCore.js'), 'utf8')
const runWebTests = new Function(`${source}\nreturn runWebTests`)()

const CSS = `
:root { --brand: #1a5fb4; --gap: 1rem; --fs: 18px }
* { box-sizing: border-box }
body { font-family: Arial, sans-serif; font-size: var(--fs); color: #222; background: #fff; margin: 0 }
h1 { font-size: clamp(1.5rem, 2vw + 1rem, 3rem); color: var(--brand); margin: 0 0 var(--gap) }
.row { display: flex; flex-direction: column; gap: var(--gap) 2rem; padding: 0.5em 1.5em }
.row > .card { flex: 1 1 200px; border: 2px solid var(--brand); border-radius: 8px; padding: calc(var(--gap) / 2) }
.card p { margin: 0 auto; font-size: 0.875em; max-width: 90% }
@media (min-width: 600px) { .row { flex-direction: row } .card p { font-size: 1.25rem } }
@media (min-width: 900px) and (max-width: 1100px) { :root { --gap: 2rem } .row { padding: 1rem } }
@media (prefers-color-scheme: dark) { body { background: #111; color: #eee } }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px }
#special.card { background: rgb(10 20 30 / 50%) }
a { color: #0b5 } a.btn { background: hsl(210 50% 40%); color: white; font-weight: bold }
`
const HTML = `<h1>Title</h1><div class="row"><div class="card" id="special"><p>One</p></div><div class="card"><p>Two</p><a class="btn" href="#">Go</a></div></div><div class="grid"><span>a</span></div>`

const CHECKS = [
  ['h1', 'font-size'], ['h1', 'color'], ['h1', 'margin-bottom'], ['body', 'font-size'], ['body', 'background-color'],
  ['.row', 'flex-direction'], ['.row', 'row-gap'], ['.row', 'column-gap'], ['.row', 'padding-left'], ['.row', 'padding-top'],
  ['.card', 'border-top-width'], ['.card', 'border-top-color'], ['.card', 'border-radius'], ['.card', 'padding-left'],
  ['.card p', 'font-size'], ['.card p', 'max-width'], ['.card', 'flex-grow'], ['.card', 'flex-basis'],
  ['#special', 'background-color'], ['a.btn', 'background-color'], ['a.btn', 'font-weight'], ['a.btn', 'color'], ['.grid', 'column-gap'],
  ['body', 'color'], ['.card p', 'color'],
]
const CONTEXTS = [
  { name: '360 light', width: 360, scheme: 'light' },
  { name: '700 light', width: 700, scheme: 'light' },
  { name: '1000 light', width: 1000, scheme: 'light' },
  { name: '1024 dark', width: 1024, scheme: 'dark' },
]

for (const c of CONTEXTS) {
  test(`fidelity: the checker's computed values equal Chromium's at ${c.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: c.width, height: 768 }, colorScheme: c.scheme })
    const page = await context.newPage()
    await page.setContent(buildDocument({ html: HTML, css: CSS, js: '' }))
    await page.addScriptTag({ content: source })
    const rows = await page.evaluate(
      ({ checks, at }) =>
        checks.map(([selector, property]) => {
          const el = document.querySelector(selector)
          const real = getComputedStyle(el).getPropertyValue(property)
          // ask the checker: does "computed" equal what the browser reports? (a match means its own value is the same text)
          const mine = runWebTests(document, [{ label: 'x', selector, at, computed: { property, value: real } }])[0].pass
          return { selector, property, real, mine }
        }),
      { checks: CHECKS, at: { width: c.width, scheme: c.scheme } },
    )
    const bad = rows.filter((r) => !r.mine)
    expect(bad, JSON.stringify(bad, null, 1)).toEqual([])
    await context.close()
  })
}

test('parity: Chromium and jsdom give the same answers', async ({ browser }) => {
  const tests = [
    { label: 'a', selector: 'h1', at: { width: 360 }, computed: { property: 'font-size', value: '24px' } },
    { label: 'b', selector: '.row', at: { width: 360 }, computed: { property: 'flex-direction', value: 'column' } },
    { label: 'c', selector: '.row', at: { width: 700 }, computed: { property: 'flex-direction', value: 'row' } },
    { label: 'd', selector: 'body', contrast: 4.5 },
    { label: 'e', selector: 'body', at: { scheme: 'dark' }, contrast: 4.5 },
    { label: 'f', selector: 'a.btn', contrast: 4.5 },
    { label: 'g', selector: 'body', a11y: 'heading-order' },
    { label: 'h', selector: 'body', noHorizontalScroll: true, at: { width: 360 } },
    { label: 'i', selector: 'h1', computed: { property: 'color', value: 'red' } },
    { label: 'j', selector: 'body', cssIncludes: '@media (min-width: 600px)' },
  ]
  const code = { html: HTML, css: CSS, js: '' }
  const dom = new JSDOM(buildDocument(code))
  const inNode = runWebTests(dom.window.document, tests).map((r) => r.pass)
  const page = await browser.newPage()
  await page.setContent(buildDocument(code))
  await page.addScriptTag({ content: source })
  const inBrowser = await page.evaluate((t) => runWebTests(document, t).map((r) => r.pass), tests)
  expect(inBrowser).toEqual(inNode)
  expect(inNode).toEqual([true, true, true, true, false, true, true, true, false, true]) // e: the blue h1 is too dim on the dark page
})

test('a real browser: the stated "no horizontal scroll" rule agrees with the page really not scrolling sideways', async ({ browser }) => {
  const good = { html: '<div class="b">x</div><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="900" alt="">', css: 'img{max-width:100%;height:auto} .b{width:600px;max-width:100%}' }
  const bad = { html: '<div class="b">x</div>', css: '.b{width:600px}' }
  const page = await browser.newPage({ viewport: { width: 360, height: 700 } })
  for (const [code, expected] of [[good, true], [bad, false]]) {
    await page.setContent(buildDocument({ ...code, js: '' }))
    await page.addScriptTag({ content: source })
    const rule = await page.evaluate(() => runWebTests(document, [{ label: 'x', selector: 'body', noHorizontalScroll: true, at: { width: 360 } }])[0].pass)
    const real = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
    expect([rule, real]).toEqual([expected, expected])
  }
})

test('the page policy: no remote images or fonts, but the app\'s own folder and data: still work', async ({ browser }) => {
  const { createServer } = await import('node:http')
  const hits = []
  const png = Buffer.from('R0lGODlhAQABAAAAACw=', 'base64')
  const server = createServer((req, res) => {
    hits.push(req.url)
    res.writeHead(200, { 'content-type': req.url.endsWith('.woff2') ? 'font/woff2' : 'image/gif', 'access-control-allow-origin': '*' })
    res.end(png)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  const remote = `http://127.0.0.1:${port}/remote`
  const base = `http://127.0.0.1:${port}/app/`
  const html = `<img src="${remote}/a.gif" alt=""><img src="images/own.gif" alt=""><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="">`
  const css = `@font-face{font-family:X;src:url(${remote}/f.woff2)} body{font-family:X;background:url(${remote}/bg.gif)}`
  const page = await browser.newPage()
  const load = async (opts) => {
    hits.length = 0
    // a sandboxed srcdoc iframe, exactly as the app shows it
    await page.setContent(`<iframe sandbox="allow-scripts" srcdoc="${buildDocument({ html, css, js: '' }, opts).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe>`)
    await page.waitForTimeout(800)
    return [...hits]
  }
  const withPolicy = await load({ base, csp: true })
  expect(withPolicy.filter((u) => u.startsWith('/remote'))).toEqual([])
  expect(withPolicy).toContain('/app/images/own.gif')
  const without = await load({ base })
  expect(without.filter((u) => u.startsWith('/remote')).length).toBeGreaterThan(0) // (shows the test can see a leak)
  server.close()
})

// ---- every canonical solution of the web courses, in a real browser --------------------------------------------------
// For each task of the Intermediate and Advanced courses: Chromium and jsdom give the same results for the solution, all
// pass, and wherever a test says "no horizontal scroll" at a width, a real page of that width really does not scroll sideways.
import { readdirSync } from 'node:fs'

const lessonDir = join(import.meta.dirname, '..', 'src', 'lessons')
const webLessons = readdirSync(lessonDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(join(lessonDir, f), 'utf8')))
  .filter((l) => l.runtime === 'web' && ['web-intermediate', 'web-advanced'].includes(l.course))

for (const lesson of webLessons) {
  test(`solutions in Chromium agree with jsdom: ${lesson.id}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } })
    const problems = []
    for (const task of lesson.tasks) {
      const code = { html: '', css: '', js: '', ...task.solution }
      const dom = new JSDOM(buildDocument(code))
      const inNode = runWebTests(dom.window.document, task.tests).map((r) => r.pass)
      dom.window.close()
      await page.setContent(buildDocument(code))
      await page.addScriptTag({ content: source })
      const inBrowser = await page.evaluate((t) => runWebTests(document, t).map((r) => r.pass), task.tests)
      if (JSON.stringify(inBrowser) !== JSON.stringify(inNode)) problems.push(`${task.id}: Chromium and jsdom disagree`)
      if (inBrowser.some((p) => !p)) problems.push(`${task.id}: the solution fails in Chromium: ${task.tests.filter((_, i) => !inBrowser[i]).map((t) => t.label)}`)
      for (const width of new Set(task.tests.filter((t) => t.noHorizontalScroll).map((t) => t.at.width))) {
        await page.setViewportSize({ width, height: 768 })
        await page.setContent(buildDocument(code))
        const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
        if (scrolls) problems.push(`${task.id}: a real page ${width}px wide scrolls sideways`)
        await page.setViewportSize({ width: 1024, height: 768 })
      }
    }
    expect(problems).toEqual([])
  })
}
