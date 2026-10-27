// Writes the `solution` of every trace_table task from its program: the table is COMPUTED by the engine (src/tasks/checkers/auto/trace.js),
// never typed. `npm run verify-lessons` fails when a lesson's solution differs from the computed table; run this to fix it.
//   node scripts/trace-solutions.mjs           write the solutions
//   node scripts/trace-solutions.mjs --check   exit 1 if any lesson is out of date
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expectedCells, tableOf } from '../src/tasks/checkers/trace_table.js'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lessons')
const check = process.argv.includes('--check')
let changed = 0
let problems = 0
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const path = join(dir, file)
  const text = readFileSync(path, 'utf8')
  const lesson = JSON.parse(text)
  let touched = false
  for (const task of lesson.tasks) {
    if (task.type !== 'trace_table') continue
    const t = tableOf(task.spec)
    if (!t.ok) { console.error(`${lesson.id}/${task.id}: ${t.problem}`); problems++; continue }
    const want = { cells: expectedCells(task.spec) }
    if (JSON.stringify(task.solution) !== JSON.stringify(want)) { task.solution = want; touched = true }
  }
  if (touched) {
    changed++
    if (check) console.error(`${lesson.id}: trace table solutions are out of date`)
    else writeFileSync(path, `${JSON.stringify(lesson, null, 2)}\n`)
  }
}
if (problems || (check && changed)) process.exit(1)
console.log(changed ? `trace solutions written in ${changed} lesson(s)` : 'trace solutions are up to date')
