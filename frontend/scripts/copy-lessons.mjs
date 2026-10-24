// Copies the lesson JSON files to codelab/lesson_data/ so the Frappe importer can read them at
// runtime without needing the frontend source tree. NOT under public/: lessons hold the solutions.
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'src', 'lessons')
const dest = join(root, '..', 'codelab', 'lesson_data')

rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
let n = 0
for (const f of readdirSync(src).filter((f) => f.endsWith('.json'))) {
  cpSync(join(src, f), join(dest, f))
  n++
}
console.log(`[copy-lessons] copied ${n} lesson files to codelab/lesson_data`)
