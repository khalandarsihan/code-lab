// Fails if a lesson solution can be found in the built front end. Run after `npm run build:frappe`:
// a Frappe build must not contain lesson JSON, because solutions are only handed out by the server.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { secretTexts } from '../src/tasks/checkers/index.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const lessonDir = join(root, 'src', 'lessons')
const outDir = join(root, '..', 'codelab', 'public', 'frontend')

const files = []
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (name !== 'pyodide') walk(path) // Pyodide is third-party and big
    } else if (/\.(js|mjs|css|html|json|map)$/.test(name)) files.push(path)
  }
}
walk(outDir)
const built = files.map((f) => readFileSync(f, 'utf8')).join('\n')

// For each solution take its longest line (at least 10 characters) as a fingerprint.
const prints = []
for (const f of readdirSync(lessonDir).filter((f) => f.endsWith('.json'))) {
  const lesson = JSON.parse(readFileSync(join(lessonDir, f), 'utf8'))
  for (const task of lesson.tasks) {
    if (task.type && task.type !== 'code') {
      // An activity: its reasons, explanations, feedback, goals and typed answers must not be in the browser build either.
      for (const text of secretTexts(task.type, task.spec)) if (typeof text === 'string' && text.length >= 10) prints.push({ where: `${lesson.id}/${task.id}`, line: text })
      continue
    }
    const parts = typeof task.solution === 'string' ? [task.solution] : Object.values(task.solution)
    for (const part of parts) {
      const line = part.split('\n').map((l) => l.trim()).sort((a, b) => b.length - a.length)[0]
      // A web page's longest line is often a plain CSS line the app's own style sheets also contain (`justify-content: space-between;`),
      // so for web parts a short longest line is not a fingerprint: the whole part is (a copy of the lesson would hold all of it).
      const web = typeof task.solution !== 'string'
      const print = web && line && line.length < 40 ? part.trim() : line
      if (print && print.length >= 10) prints.push({ where: `${lesson.id}/${task.id}`, line: print })
    }
  }
}

const leaks = prints.filter(({ line }) => built.includes(line) || built.includes(JSON.stringify(line).slice(1, -1)))
if (leaks.length) {
  console.error(`Solutions found in the built front end (${leaks.length}):`)
  for (const l of leaks) console.error(`  ${l.where}: ${l.line}`)
  process.exit(1)
}
console.log(`No lesson solutions in the build (${prints.length} fingerprints checked in ${files.length} files).`)
