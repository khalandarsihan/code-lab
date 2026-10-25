// Sizes of a build: what the browser downloads to show the first page (the files index.html loads) and the largest chunks.
//   npm run build && npm run bundle-report              the local demo build (codelab/public/frontend)
//   npm run bundle-report -- --dir ../codelab/public/frontend --json out.json
// "Initial" = the scripts and styles index.html asks for (module script, preloads, stylesheets). Everything else is loaded when needed.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const args = process.argv.slice(2)
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback)
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, flag('--dir', '../codelab/public/frontend'))
const html = readFileSync(join(dir, 'index.html'), 'utf8')

const gz = (file) => gzipSync(readFileSync(file)).length
const kb = (n) => `${(n / 1024).toFixed(1)} kB`

const initial = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1])
const all = []
const walk = (d) => {
  for (const name of readdirSync(d)) {
    const path = join(d, name)
    if (statSync(path).isDirectory()) walk(path)
    else if (/\.(js|css)$/.test(name) && !path.includes('/pyodide/')) all.push(path)
  }
}
walk(join(dir, 'assets'))

const rows = all.map((path) => ({ file: path.slice(dir.length + 1), raw: statSync(path).size, gzip: gz(path) }))
const sum = (list) => ({ raw: list.reduce((n, r) => n + r.raw, 0), gzip: list.reduce((n, r) => n + r.gzip, 0), files: list.length })
const isInitial = (r) => initial.includes(r.file)
const report = {
  initialJs: sum(rows.filter((r) => isInitial(r) && r.file.endsWith('.js'))),
  initialCss: sum(rows.filter((r) => isInitial(r) && r.file.endsWith('.css'))),
  allJs: sum(rows.filter((r) => r.file.endsWith('.js'))),
  allCss: sum(rows.filter((r) => r.file.endsWith('.css'))),
  largest: rows.filter((r) => r.file.endsWith('.js')).sort((a, b) => b.raw - a.raw).slice(0, 8),
}

const line = (label, s) => `${label.padEnd(26)} ${kb(s.raw).padStart(11)}  gzip ${kb(s.gzip).padStart(10)}  (${s.files} file${s.files === 1 ? '' : 's'})`
console.log(line('first page, JavaScript', report.initialJs))
console.log(line('first page, CSS', report.initialCss))
console.log(line('all JavaScript', report.allJs))
console.log(line('all CSS', report.allCss))
console.log('largest chunks:')
for (const r of report.largest) console.log(`  ${r.file.padEnd(52)} ${kb(r.raw).padStart(11)}  gzip ${kb(r.gzip).padStart(10)}`)
const out = flag('--json', null)
if (out) writeFileSync(out, JSON.stringify(report, null, 2) + '\n')
