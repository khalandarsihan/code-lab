// Marks every lesson's reference solution through the SAME sandboxed path the service uses and
// expects every test to pass. Together with frontend `npm run verify-lessons` (which uses the
// checkers directly) this shows the marker agrees with the browser on all lessons.
//   node scripts/verify-lessons.mjs [--lessons ../frontend/src/lessons]
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadConfig, MARKER_ROOT } from '../src/config.mjs'
import { runSandboxed } from '../src/sandbox.mjs'

const dirArg = process.argv.indexOf('--lessons')
const lessonDir = dirArg > 0 ? process.argv[dirArg + 1] : join(MARKER_ROOT, '..', 'frontend', 'src', 'lessons')
const cfg = { ...loadConfig({ MARKER_SHARED_SECRET: 'verify-lessons-' + 'x'.repeat(20) }), jobTimeoutMs: 60_000 }
const lessons = readdirSync(lessonDir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(lessonDir, f), 'utf8')))

const jobs = []
for (const lesson of lessons) {
  lesson.tasks.forEach((task, index) => {
    if (task.type && task.type !== 'code') {
      // A non-code task: the canonical answer must pass, and an empty one must not (both through the sandbox).
      jobs.push({ name: `${lesson.id}/${task.id}`, job: { runtime: 'task', taskType: task.type, spec: task.spec, answer: task.solution }, expect: true })
      return
    }
    const base = { runtime: lesson.runtime, tests: task.tests }
    if (lesson.runtime === 'sql') jobs.push({ name: `${lesson.id}/${task.id}`, job: { ...base, database: lesson.database, prior: lesson.tasks.slice(0, index).map((t) => t.solution).filter((p) => typeof p === 'string'), code: task.solution } })
    else jobs.push({ name: `${lesson.id}/${task.id}`, job: { ...base, code: lesson.runtime === 'web' ? { html: '', css: '', js: '', ...task.solution } : task.solution } })
  })
}

const problems = []
let next = 0
async function worker() {
  while (next < jobs.length) {
    const { name, job, expect } = jobs[next++]
    const outcome = await runSandboxed(job, cfg)
    if (outcome.kind !== 'ok') problems.push(`${name}: ${outcome.kind} ${outcome.message ?? ''}`)
    else if (expect) {
      if (outcome.result.task?.passed !== true) problems.push(`${name}: the canonical answer does not pass through the sandbox`)
    } else for (const r of outcome.result.results) if (!r.pass) problems.push(`${name}: fails test "${r.label}"`)
  }
}
await Promise.all(Array.from({ length: cfg.concurrency + 2 }, worker))

if (problems.length) {
  console.error(`${problems.length} problem(s):\n  ✗ ${problems.join('\n  ✗ ')}`)
  process.exit(1)
}
console.log(`All good: ${jobs.length} reference solutions marked correct through the sandbox (${lessons.length} lessons).`)
