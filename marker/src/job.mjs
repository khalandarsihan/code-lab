// Entry point of the sandboxed child process. Reads one job on stdin, writes one result on stdout.
// It is started by sandbox.mjs with an EMPTY environment and Node's permission model switched on.
import './preload.mjs'
import { runJob } from './checkers.mjs'

const MAX_JOB_BYTES = 4 * 1024 * 1024
const chunks = []
let size = 0
for await (const chunk of process.stdin) {
  size += chunk.length
  if (size > MAX_JOB_BYTES) process.exit(3)
  chunks.push(chunk)
}

let out
let touchedStudentCode = false
try {
  const { job, cfg, options } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const result = await runJob(job, cfg, options, () => (touchedStudentCode = true))
  out = { ok: true, ...result }
} catch (e) {
  // A failure while the student's code is being run or checked is the answer's fault (it crashed the
  // checker); a failure before that is ours.
  out = { ok: false, error: 'checker_error', student: touchedStudentCode, message: String(e?.message ?? e).slice(0, 300) }
}
// One line, then leave at once: nothing the student code left behind (timers, handles) may keep us alive.
process.stdout.write(JSON.stringify(out) + '\n', () => process.exit(0))
