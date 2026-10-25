// The marker's HTTP front door. Authenticated with a shared secret, bound to an internal address.
// It never runs student code itself: every job goes to a fresh, sandboxed child (sandbox.mjs).
import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { loadConfig } from './config.mjs'
import { runSandboxed } from './sandbox.mjs'
import { BadRequest, validateRequest } from './validate.mjs'

const digest = (text) => createHash('sha256').update(text).digest()

const MESSAGES = {
  timeout: 'Your program ran for too long and was stopped.',
  memory: 'Your program used too much memory and was stopped.',
  output: 'Your program produced far too much output and was stopped.',
  crash: 'Your program stopped the checker.',
}

/** Turn a sandbox outcome into the response body. Student-caused failures are a normal, failed answer. */
export function toResponse(job, outcome) {
  if (outcome.kind === 'ok') {
    const { results, runError, task } = outcome.result
    return { status: 200, body: { ok: true, results, run_error: runError ?? null, ...(task ? { task } : {}), duration_ms: outcome.durationMs } }
  }
  if (MESSAGES[outcome.kind]) {
    // Contained: the answer fails every test, and the service carries on.
    const task = job.runtime === 'task' ? { passed: false, score: 0, details: { contained: outcome.kind } } : undefined
    return {
      status: 200,
      body: {
        ok: true,
        ...(task ? { task } : {}),
        results: (job.tests ?? [{ label: 'Task' }]).map((t) => ({ label: String(t.label), pass: false })),
        run_error: MESSAGES[outcome.kind],
        contained: outcome.kind,
        duration_ms: outcome.durationMs,
      },
    }
  }
  return { status: 502, body: { ok: false, error: 'checker_failed', message: 'The checker could not run this answer.' } }
}

export function createMarkerServer(cfg, { runner = runSandboxed } = {}) {
  const secretDigest = digest(cfg.secret)
  let running = 0
  const waiting = []

  const acquire = () =>
    new Promise((resolve, reject) => {
      if (running < cfg.concurrency) {
        running++
        return resolve()
      }
      if (waiting.length >= cfg.queueMax) return reject(new Error('busy'))
      waiting.push(resolve)
    })
  const release = () => {
    const next = waiting.shift()
    if (next) next()
    else running--
  }

  const send = (res, status, body) => {
    const text = JSON.stringify(body)
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(text) })
    res.end(text)
  }

  const server = createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/healthz') return send(res, 200, { ok: true })
      if (req.method !== 'POST' || req.url !== '/mark') return send(res, 404, { ok: false, error: 'not_found' })

      const given = req.headers['x-marker-secret']
      if (typeof given !== 'string' || !timingSafeEqual(digest(given), secretDigest)) {
        return send(res, 401, { ok: false, error: 'unauthorized' })
      }

      if (Number(req.headers['content-length']) > cfg.maxBodyBytes) {
        res.setHeader('connection', 'close')
        return send(res, 413, { ok: false, error: 'too_large' })
      }
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > cfg.maxBodyBytes) {
          req.destroy()
          return send(res, 413, { ok: false, error: 'too_large' })
        }
        chunks.push(chunk)
      }
      let job
      try {
        job = validateRequest(JSON.parse(Buffer.concat(chunks).toString('utf8')), cfg)
      } catch (e) {
        if (e instanceof BadRequest || e instanceof SyntaxError) return send(res, 400, { ok: false, error: 'bad_request', message: e instanceof SyntaxError ? 'Invalid JSON.' : e.message })
        throw e
      }

      try {
        await acquire()
      } catch {
        res.setHeader('retry-after', '5')
        return send(res, 503, { ok: false, error: 'busy' })
      }
      let outcome
      try {
        outcome = await runner(job, cfg)
      } finally {
        release()
      }
      const { status, body } = toResponse(job, outcome)
      return send(res, status, body)
    } catch (e) {
      console.error('marker: unexpected error', e?.message)
      if (!res.headersSent) send(res, 500, { ok: false, error: 'internal' })
    }
  })
  server.requestTimeout = cfg.jobTimeoutMs * (cfg.queueMax + 2)
  return server
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let cfg
  try {
    cfg = loadConfig()
  } catch (e) {
    console.error(`marker: ${e.message}`)
    process.exit(1)
  }
  const server = createMarkerServer(cfg)
  server.listen(cfg.port, cfg.host, () => console.log(`marker: listening on ${cfg.host}:${cfg.port} (concurrency ${cfg.concurrency})`))
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)))
}
