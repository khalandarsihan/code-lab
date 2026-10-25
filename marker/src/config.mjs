// Settings come from environment variables only. Nothing here has a default for the secret.
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const MARKER_ROOT = resolve(here, '..')

const int = (name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) => {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} must be a whole number between ${min} and ${max}`)
  return value
}

/** Read and check the settings. Throws a readable error on anything unsafe or malformed. */
export function loadConfig(env = process.env) {
  const secret = env.MARKER_SHARED_SECRET ?? ''
  if (secret.length < 24) throw new Error('MARKER_SHARED_SECRET must be set to a random string of at least 24 characters')
  return {
    secret,
    host: env.MARKER_HOST || '127.0.0.1',
    port: int('MARKER_PORT', 8710, { max: 65535 }),
    jobTimeoutMs: int('MARKER_JOB_TIMEOUT_MS', 25_000, { min: 1000, max: 120_000 }),
    maxRssMb: int('MARKER_MAX_RSS_MB', 900, { min: 128, max: 16_384 }),
    heapMb: int('MARKER_HEAP_MB', 256, { min: 64, max: 4096 }),
    concurrency: int('MARKER_CONCURRENCY', 2, { max: 32 }),
    queueMax: int('MARKER_QUEUE_MAX', 30, { max: 1000 }),
    maxCodeChars: int('MARKER_MAX_CODE_CHARS', 20_000, { max: 200_000 }),
    maxBodyBytes: int('MARKER_MAX_BODY_BYTES', 512 * 1024, { max: 8 * 1024 * 1024 }),
    maxOutputChars: int('MARKER_MAX_OUTPUT_CHARS', 20_000, { max: 1_000_000 }),
    maxResultBytes: int('MARKER_MAX_RESULT_BYTES', 64 * 1024, { max: 1024 * 1024 }),
    // Where the checkers live. By default: the browser's own files, so there is one source of truth.
    checkersDir: resolve(env.MARKER_CHECKERS_DIR || join(MARKER_ROOT, '..', 'frontend', 'src', 'runners')),
    databasesDir: resolve(env.MARKER_DATABASES_DIR || join(MARKER_ROOT, '..', 'frontend', 'src', 'databases')),
    // The non-code task checkers (quiz, match, sort, hotspot, ...): again the browser's own files.
    tasksDir: resolve(env.MARKER_TASKS_DIR || join(MARKER_ROOT, '..', 'frontend', 'src', 'tasks', 'checkers')),
  }
}
