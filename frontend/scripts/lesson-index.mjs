// Writes src/adapters/local/lessonIndex.json: the small facts about every lesson (title, grade, task ids and types, tags) that the
// local demo needs to list courses and lessons WITHOUT downloading the lessons themselves. A lesson file is fetched only when it is
// opened. `npm run build` runs this first; tests/unit/lessonIndex.test.mjs fails if the committed file is out of date.
//   node scripts/lesson-index.mjs           write the file
//   node scripts/lesson-index.mjs --check   exit 1 if the file is out of date
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const lessonDir = join(root, 'src', 'lessons')
export const indexPath = join(root, 'src', 'adapters', 'local', 'lessonIndex.json')

export function buildIndex() {
  return readdirSync(lessonDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((file) => {
      const l = JSON.parse(readFileSync(join(lessonDir, file), 'utf8'))
      return {
        id: l.id,
        file,
        track: l.track,
        ...(l.course ? { course: l.course } : {}),
        title: l.title,
        ...(l.ar?.title ? { arTitle: l.ar.title } : {}),
        grade: l.grade,
        runtime: l.runtime,
        ...(l.teacher_review_recommended === true ? { teacherReviewRecommended: true } : {}),
        learningObjectives: l.learning_objectives ?? [],
        curriculumTags: l.curriculum_tags ?? [],
        tasks: l.tasks.map((t) => ({ id: t.id, type: t.type ?? 'code', ...(t.spec?.challenge ? { challenge: true } : {}) })),
      }
    })
}

export const serialise = (index) => `${JSON.stringify(index)}\n`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = serialise(buildIndex())
  if (process.argv.includes('--check')) {
    let current = ''
    try {
      current = readFileSync(indexPath, 'utf8')
    } catch {
      /* missing */
    }
    if (current !== text) {
      console.error('src/adapters/local/lessonIndex.json is out of date. Run: npm run lesson-index')
      process.exit(1)
    }
    console.log('lessonIndex.json is up to date')
  } else {
    writeFileSync(indexPath, text)
    console.log(`lessonIndex.json written (${JSON.parse(text).length} lessons, ${(text.length / 1024).toFixed(1)} kB)`)
  }
}
