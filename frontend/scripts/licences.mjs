// Lists every RUNTIME npm dependency (the front end's and the marker's, with their own dependencies) with its version and
// licence, writes docs/third-party-licences.md, and fails on a licence that is not allowed. Reads the package-lock.json files
// (which record each package's licence), so it needs no install.   npm run licences          rewrite the file, check licences
//                                                                   npm run licences -- --check   also fail if the file is out of date (CI)
// Allowed: MIT, BSD, Apache-2.0, ISC, MPL-2.0 (used unmodified). Anything else needs a written, reviewed exception below.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(root, 'docs', 'third-party-licences.md')
const ALLOWED = [/^MIT$/, /^BSD-[23]-Clause$/, /^Apache-2\.0$/, /^ISC$/, /^MPL-2\.0$/]

// Licences that are NOT on the allowed list but are accepted after a reading of the licence text. A person must confirm each.
// The exception is for the licence AS A WHOLE and applies to every package that carries it.
const EXCEPTIONS = {
  'MIT-0': 'MIT with the attribution requirement removed: strictly more permissive than MIT (two small build-time CSS helpers that jsdom needs in the marker).',
  'BlueOak-1.0.0': 'A permissive, OSI-approved licence in the same family as MIT/ISC (lru-cache, used by jsdom in the marker).',
  'CC0-1.0': 'A public-domain dedication for DATA (mdn-data, used by jsdom in the marker). No obligations.',
  'OFL-1.1': 'SIL Open Font License: lets the fonts be bundled and redistributed; its restrictions (no selling the font on its own, rename modified versions) do not touch an app that only uses them. Used for the Inter and IBM Plex Sans Arabic fonts that were already in the app, and for Cormorant Garamond, Inter and IBM Plex Sans Arabic in the certificate renderer.',
  'PSF-2.0': 'The Python Software Foundation licence: a permissive licence in the same family as BSD (greenlet, which Playwright for Python requires; greenlet is MIT AND PSF-2.0).',
}

const SOURCES = [
  { name: 'frontend', dir: 'frontend' },
  { name: 'marker', dir: 'marker' },
]

/** True when an SPDX expression is allowed: "A OR B" needs one allowed side, "A AND B" needs both. */
function judge(expression, allowedBy) {
  const text = String(expression ?? '').trim()
  if (!text || /unlicen[sc]ed|see license|^SEE /i.test(text)) return { ok: false, how: 'none' }
  const clean = text.replace(/^\(|\)$/g, '')
  if (/ OR /.test(clean)) return clean.split(' OR ').map((p) => judge(p, allowedBy)).find((r) => r.ok) ?? { ok: false, how: 'none' }
  if (/ AND /.test(clean)) {
    const parts = clean.split(' AND ').map((p) => judge(p, allowedBy))
    return parts.every((r) => r.ok) ? { ok: true, how: parts.some((r) => r.how === 'exception') ? 'exception' : 'allowed' } : { ok: false, how: 'none' }
  }
  if (ALLOWED.some((re) => re.test(clean))) return { ok: true, how: 'allowed' }
  if (EXCEPTIONS[clean]) return { ok: true, how: 'exception' }
  return { ok: false, how: 'none' }
}

function runtimePackages(dir) {
  const pkg = JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8'))
  const lock = JSON.parse(readFileSync(join(root, dir, 'package-lock.json'), 'utf8')).packages
  const resolve = (from, name) => {
    let base = from
    for (;;) {
      const key = `${base}${base ? '/' : ''}node_modules/${name}`
      if (lock[key]) return key
      if (!base) return null
      const cut = base.lastIndexOf('/node_modules/')
      base = cut === -1 ? '' : base.slice(0, cut)
    }
  }
  const seen = new Map()
  const queue = Object.keys(pkg.dependencies ?? {}).map((n) => resolve('', n))
  while (queue.length) {
    const key = queue.pop()
    if (!key || seen.has(key)) continue
    const entry = lock[key]
    seen.set(key, entry)
    for (const dep of [...Object.keys(entry.dependencies ?? {}), ...Object.keys(entry.optionalDependencies ?? {})]) queue.push(resolve(key, dep))
  }
  return [...seen].map(([key, e]) => ({ name: key.slice(key.lastIndexOf('node_modules/') + 13), version: e.version, license: e.license ?? '' }))
}

const rows = new Map()
for (const source of SOURCES) {
  for (const p of runtimePackages(source.dir)) {
    const id = `${p.name}@${p.version}`
    const row = rows.get(id) ?? { ...p, used: new Set() }
    row.used.add(source.name)
    rows.set(id, row)
  }
}

const list = [...rows.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
const bad = []
for (const row of list) {
  const verdict = judge(row.license, true)
  row.how = verdict.how
  if (!verdict.ok) bad.push(row)
}

// The server side: Python packages and font files, listed in docs/python-dependencies.json (there is no lock file to read them from).
const serverRows = JSON.parse(readFileSync(join(root, 'docs', 'python-dependencies.json'), 'utf8'))
for (const row of serverRows) {
  const verdict = judge(row.license, true)
  row.how = verdict.how
  if (!verdict.ok) bad.push(row)
}

const lines = [
  '# Third-party licences',
  '',
  'Every package that ships with (or runs in) the app: the front end (`frontend/`) and the marker service (`marker/`), including the packages they depend on.',
  'Build and test tools (Vite, Vitest, Playwright, axe-core for the accessibility checks, ...) are not listed because they are not part of what is deployed. The one with a licence outside MIT/BSD/ISC/Apache is `axe-core` and `@axe-core/playwright` (MPL-2.0, used unmodified, only in the tests).',
  'Generated by `npm run licences` from the two `package-lock.json` files; do not edit by hand. CI runs `npm run licences -- --check`.',
  '',
  '**Allowed licences:** MIT, BSD-2/3-Clause, Apache-2.0, ISC, MPL-2.0 (as an unmodified dependency). GPL, AGPL, LGPL and unlicensed packages are not allowed;',
  'the script fails when it finds one. Nothing is loaded from a CDN at run time: every package below is installed from npm and served by this app.',
  '',
  `${list.length} packages.`,
  '',
  '| Package | Version | Licence | Used by | Note |',
  '| --- | --- | --- | --- | --- |',
  ...list.map((r) => `| ${r.name} | ${r.version} | ${r.license || '(none)'} | ${[...r.used].join(', ')} | ${r.how === 'exception' ? 'reviewed exception (see below)' : ''} |`),
  '',
  '## Server side: certificates (Python packages and fonts)',
  '',
  'The certificate renderer runs on the Frappe server. These are listed by hand in `docs/python-dependencies.json` (checked against the same allowed list by `npm run licences`).',
  '',
  '| Package | Version | Licence | Kind | Used by | Note |',
  '| --- | --- | --- | --- | --- | --- |',
  ...serverRows.map((r) => `| ${r.name} | ${r.version} | ${r.license} | ${r.kind} | ${r.usedBy} | ${r.note}${r.how === 'exception' ? ' (reviewed exception, see below)' : ''} |`),
  '',
  '**Chromium** is also needed on the server (`playwright install --with-deps chromium`). It is a separate browser program that the renderer starts for each batch of certificates; it is not a Python package and is not linked into the app. It is made of many components under various open-source licences (Chromium itself is BSD-3-Clause), so it is not in the table; install it only from Playwright\'s own download or your operating system\'s package.',
  '',
  '**Why not WeasyPrint?** WeasyPrint (BSD-3-Clause) would have been the first choice, but it depends on `Pyphen`, which is licensed GPL 2+ / LGPL 2.1+ / MPL 1.1 (and its dictionaries GPL / LGPL / MPL). None of those is on the allowed list, so Playwright (Apache-2.0) is used instead.',
  '',
  '## Reviewed exceptions',
  '',
  'These licences are not on the allowed list. They were read and accepted for the reason given; **a person responsible for the project should confirm each one**.',
  '',
  ...Object.entries(EXCEPTIONS).map(([k, v]) => `* **${k}**: ${v}`),
  '',
  '## Other notes',
  '',
  '* **Blockly** (`blockly`, Apache-2.0) is the block-coding editor. Its Arabic and English interface texts come from the package itself. Its `jsdom` peer dependency is only used when Blockly runs under Node (the front end tests); the browser build never loads it.',
  '* **Pyodide** (MPL-2.0) is used unmodified; it brings its own copy of the Python standard library.',
  '* The Python side (the Frappe app) needs Frappe, which is licensed separately (MIT), and the packages in the server table above (`playwright` and `segno` in `pyproject.toml`).',
  '',
]
const text = lines.join('\n')

if (bad.length) {
  console.error('Disallowed or unknown licences:')
  for (const r of bad) console.error(`  ✗ ${r.name}@${r.version}: ${r.license || '(no licence recorded)'}`)
  process.exit(1)
}
if (process.argv.includes('--check')) {
  let current = ''
  try { current = readFileSync(OUT, 'utf8') } catch { /* missing */ }
  if (current !== text) {
    console.error('docs/third-party-licences.md is out of date. Run `npm run licences` in frontend/ and commit the result.')
    process.exit(1)
  }
  console.log(`Licences OK and docs/third-party-licences.md is current (${list.length} packages).`)
} else {
  writeFileSync(OUT, text)
  console.log(`Wrote docs/third-party-licences.md (${list.length} packages); all licences allowed or reviewed.`)
}
