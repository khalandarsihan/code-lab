import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { loadConfig } from '../src/config.mjs'
import { createMarkerServer } from '../src/server.mjs'

export const SECRET = 'canary-secret-' + 'k'.repeat(30)

export function testConfig(over = {}) {
  const cfg = loadConfig({ MARKER_SHARED_SECRET: SECRET })
  return { ...cfg, jobTimeoutMs: 20_000, maxRssMb: 700, concurrency: 3, ...over }
}

/** Start the marker on a free port in this process. Returns { url, post, close }. */
export async function startMarker(over = {}, options) {
  const cfg = testConfig(over)
  const server = createMarkerServer(cfg, options)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}`
  const post = async (body, headers = { 'x-marker-secret': SECRET }, path = '/mark') => {
    const res = await fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  }
  return { cfg, url, post, close: () => new Promise((resolve) => server.close(resolve)) }
}

export const python = (code, tests) => ({ runtime: 'python', code, tests })
export const passes = (r) => r.body.results.map((x) => x.pass)

/** A local server that records every request it gets: proves student code could not reach the network. */
export async function startSpy() {
  const hits = []
  const server = createServer((req, res) => {
    hits.push(req.url)
    res.end('spy')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { hits, port: server.address().port, close: () => new Promise((resolve) => server.close(resolve)) }
}

/** Number of marker child processes alive right now (they run src/job.mjs). */
export function childCount() {
  try {
    return execFileSync('pgrep', ['-fc', 'marker/src/job.mjs'], { encoding: 'utf8' }).trim() * 1
  } catch {
    return 0 // pgrep exits 1 when nothing matches
  }
}
