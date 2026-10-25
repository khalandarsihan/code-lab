// Runs ONE job in a fresh child process that is as powerless as we can make it.
//
//   - fresh process per job: no state ever carries from one student's code to the next
//   - EMPTY environment: no secret, token or path is inherited (the shared secret stays in the parent)
//   - Node permission model: no file read outside the marker's own code and the checkers, no file
//     write at all, no child processes, no worker threads, no native addons, no WASI
//   - hard wall-clock timeout, memory watchdog on the resident set, cap on the size of the answer
//   - the child is killed with SIGKILL (the whole process group)
//
// The container (see Dockerfile / docker-compose.yml) adds: non-root, read-only root file system,
// all capabilities dropped, no network, CPU and memory limits. Those are the limits that really hold.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MARKER_ROOT } from './config.mjs'

const jobScript = join(dirname(fileURLToPath(import.meta.url)), 'job.mjs')

/** The flags the child gets. Exported so the tests can show exactly what is switched on. */
export function nodeArgs(cfg) {
  return [
    '--permission',
    `--allow-fs-read=${MARKER_ROOT}`,
    `--allow-fs-read=${cfg.checkersDir}`,
    `--allow-fs-read=${cfg.databasesDir}`,
    `--allow-fs-read=${cfg.tasksDir}`,
    // No --allow-fs-write, --allow-child-process, --allow-worker, --allow-addons or --allow-wasi: all denied.
    `--max-old-space-size=${cfg.heapMb}`,
    '--disable-proto=delete',
    '--disallow-code-generation-from-strings',
    '--no-warnings',
    jobScript,
  ]
}

/** Resident memory of a process in MB, or null when it cannot be read. */
export function readRssMb(pid) {
  try {
    if (existsSync('/proc/self/status')) {
      const status = readFileSync(`/proc/${pid}/status`, 'utf8')
      const kb = /VmRSS:\s+(\d+)\s+kB/.exec(status)
      return kb ? Number(kb[1]) / 1024 : null
    }
  } catch {
    return null
  }
  return null
}

/**
 * Run a job. Always resolves (never rejects):
 *   { kind: 'ok', result }                                 the checker finished
 *   { kind: 'timeout' | 'memory' | 'output' | 'crash' }   the student's code was contained
 *   { kind: 'error', message }                             the checker itself failed (not the student's fault)
 */
export function runSandboxed(job, cfg, { childEnv = {}, extraArgs = [], options = {} } = {}) {
  return new Promise((resolve) => {
    const cwd = mkdtempSync(join(tmpdir(), 'marker-'))
    const started = Date.now()
    const child = spawn(process.execPath, [...extraArgs, ...nodeArgs(cfg)], {
      cwd,
      env: { ...childEnv }, // empty unless the tests ask for something
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: true,
      windowsHide: true,
    })

    let stdout = ''
    let stderr = ''
    let settled = false
    let killedFor = null

    const finish = (value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      clearInterval(watchdog)
      try {
        process.kill(-child.pid, 'SIGKILL') // anything left in the group
      } catch {}
      rmSync(cwd, { recursive: true, force: true })
      resolve({ ...value, durationMs: Date.now() - started })
    }
    const kill = (why) => {
      killedFor ??= why
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
    }

    const timer = setTimeout(() => kill('timeout'), cfg.jobTimeoutMs)
    const watchdog = setInterval(() => {
      const rss = readRssMb(child.pid)
      if (rss !== null && rss > cfg.maxRssMb) kill('memory')
    }, 100)

    child.stdout.on('data', (chunk) => {
      stdout += chunk
      if (stdout.length > cfg.maxResultBytes) kill('output')
    })
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 2000) stderr += chunk // only for the operator's log, never sent to anyone
    })
    child.on('error', (e) => finish({ kind: 'error', message: `could not start the checker: ${e.message}` }))
    child.on('close', (code, signal) => {
      if (killedFor) return finish({ kind: killedFor })
      if (code !== 0) return finish({ kind: 'crash', detail: signal ?? `exit ${code}`, stderr: stderr.slice(0, 500) })
      try {
        const parsed = JSON.parse(stdout.trim().split('\n').pop())
        if (parsed.ok !== true) {
          return finish(parsed.student ? { kind: 'crash', detail: String(parsed.message) } : { kind: 'error', message: String(parsed.message ?? parsed.error) })
        }
        finish({ kind: 'ok', result: parsed })
      } catch {
        finish({ kind: 'crash', detail: 'unreadable result', stderr: stderr.slice(0, 500) })
      }
    })

    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify({ job, cfg: childConfig(cfg), options }))
  })
}

/** The part of the settings the child needs. The secret is NOT among them. */
function childConfig(cfg) {
  return {
    checkersDir: cfg.checkersDir,
    databasesDir: cfg.databasesDir,
    tasksDir: cfg.tasksDir,
    maxOutputChars: cfg.maxOutputChars,
  }
}
