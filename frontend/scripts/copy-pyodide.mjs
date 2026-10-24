// Copies the Pyodide runtime from node_modules into public/pyodide so the app
// serves it itself (nothing is loaded from a CDN at runtime).
import { cpSync, mkdirSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', 'pyodide')
const dest = join(root, 'public', 'pyodide')

if (!existsSync(src)) {
  console.log('[copy-pyodide] pyodide not installed yet, skipping')
  process.exit(0)
}
rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
for (const f of readdirSync(src)) {
  if (/\.(map|md|html)$|\.d\.ts$|^package\.json$/.test(f)) continue
  cpSync(join(src, f), join(dest, f))
}
// Some servers (for example the nginx in frappe_docker) serve .mjs as application/octet-stream,
// which browsers refuse to run as a module. Ship the entry file under a .js name as well.
// pyodide.mjs loads pyodide.asm.mjs by name, so the .js copy points at a .js copy of that one too.
cpSync(join(dest, 'pyodide.asm.mjs'), join(dest, 'pyodide.asm.js'))
const entry = readFileSync(join(dest, 'pyodide.mjs'), 'utf8')
if (!entry.includes('pyodide.asm.mjs')) throw new Error('[copy-pyodide] pyodide.mjs no longer mentions pyodide.asm.mjs; update this script')
writeFileSync(join(dest, 'pyodide.js'), entry.replaceAll('pyodide.asm.mjs', 'pyodide.asm.js'))
console.log('[copy-pyodide] copied Pyodide to public/pyodide')

// sql.js: the SQLite WebAssembly file, served from our own app as well.
const wasm = join(root, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
if (existsSync(wasm)) {
  cpSync(wasm, join(root, 'public', 'sql-wasm.wasm'))
  console.log('[copy-pyodide] copied sql-wasm.wasm to public/')
}
