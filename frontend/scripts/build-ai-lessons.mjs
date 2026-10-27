// Writes the six lessons of the course "AI Awareness" (src/lessons/aw-*.json) from the authoring files in scripts/ai-awareness/.
// The lessons use made-up datasets generated from fixed seeds, so the output is reproducible.
//   npm run build-ai-lessons            write the lesson files
//   npm run build-ai-lessons -- --check fail (for CI) when a committed lesson file differs from what the script writes
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lesson1, lesson2, lesson3 } from './ai-awareness/content-a.mjs'
import { lesson4, lesson5, lesson6 } from './ai-awareness/content-b.mjs'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lessons')
const check = process.argv.includes('--check')
let differs = 0
for (const make of [lesson1, lesson2, lesson3, lesson4, lesson5, lesson6]) {
  const lesson = make()
  const file = join(dir, `${lesson.id}.json`)
  const text = `${JSON.stringify(lesson, null, 2)}\n`
  if (check) {
    if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
      console.error(`${lesson.id}: the committed file differs from what scripts/ai-awareness writes. Run: npm run build-ai-lessons`)
      differs++
    }
  } else {
    writeFileSync(file, text)
    console.log(`wrote ${lesson.id}.json (${lesson.tasks.length} tasks)`)
  }
}
if (differs) process.exit(1)
