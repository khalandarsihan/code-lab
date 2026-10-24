// A small stand-in for the Frappe site, used by the browser tests (CI has no bench for those).
// It speaks the same HTTP contract as codelab/api.py: session cookie + CSRF, the same URLs, JSON shapes and
// status codes (401 guest, 403 no role, 404 hidden, 400 bad attempt), and it serves the Frappe build at /codelab
// the way www/codelab does. It is NOT Frappe: the Python tests cover the real server code.
//
//   node tests/mock-frappe/server.mjs            (PORT, MOCK_PASSWORD, MOCK_LOGIN_DELAY_MS are read from the environment)
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createState } from './state.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2',
  '.png': 'image/png', '.zip': 'application/zip', '.map': 'application/json',
}

export function createMockServer({ buildDir = process.env.MOCK_BUILD_DIR ? resolve(process.env.MOCK_BUILD_DIR) : join(here, '..', '..', '..', 'codelab', 'public', 'frontend'), password = process.env.MOCK_PASSWORD || randomUUID(), loginDelayMs = Number(process.env.MOCK_LOGIN_DELAY_MS || 0) } = {}) {
  let state = createState({ password })
  const sessions = new Map() // sid -> { user, csrf }

  const json = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers })
    res.end(JSON.stringify(body))
  }
  const fail = (res, status, excType, message) =>
    json(res, status, {
      exc_type: excType,
      exception: `frappe.exceptions.${excType}: ${message}`,
      _server_messages: JSON.stringify([JSON.stringify({ message, indicator: 'red' })]),
    })

  const cookieSid = (req) => /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1]

  async function body(req) {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const text = Buffer.concat(chunks).toString('utf8')
    if (!text) return {}
    if ((req.headers['content-type'] ?? '').includes('json')) return JSON.parse(text)
    return Object.fromEntries(new URLSearchParams(text))
  }

  async function api(req, res, url) {
    const method = decodeURIComponent(url.pathname.replace('/api/method/', ''))
    const isPost = req.method === 'POST'
    const sid = cookieSid(req)
    const session = sid ? sessions.get(sid) : null

    if (method === 'login') {
      const args = await body(req)
      if (loginDelayMs) await new Promise((r) => setTimeout(r, loginDelayMs))
      const user = state.authenticate(args.usr, args.pwd)
      if (user === 'disabled') return fail(res, 401, 'AuthenticationError', 'User disabled or missing')
      if (!user) return fail(res, 401, 'AuthenticationError', 'Invalid login credentials')
      const newSid = randomBytes(16).toString('hex')
      sessions.set(newSid, { user: user.email, csrf: randomBytes(16).toString('hex') })
      return json(
        res, 200,
        { message: 'No App', home_page: '/codelab', full_name: user.fullName },
        { 'Set-Cookie': `sid=${newSid}; Path=/; HttpOnly; SameSite=Lax` },
      )
    }
    if (method === 'logout') {
      if (sid) sessions.delete(sid)
      return json(res, 200, {}, { 'Set-Cookie': 'sid=; Path=/; Max-Age=0' })
    }

    if (!method.startsWith('codelab.api.')) return fail(res, 404, 'DoesNotExistError', `Method ${method} not found`)
    const name = method.slice('codelab.api.'.length)

    if (!session) return fail(res, 401, 'AuthenticationError', 'Please log in to use Code Lab.')
    if (isPost && req.headers['x-frappe-csrf-token'] !== session.csrf) {
      return json(res, 400, { exc_type: 'CSRFTokenError', exception: 'frappe.exceptions.CSRFTokenError: Invalid Request' })
    }
    const user = state.user(session.user)
    if (!user.role) return fail(res, 403, 'PermissionError', 'You do not have access to Code Lab.')

    const args = isPost ? await body(req) : Object.fromEntries(url.searchParams)
    if (name === 'get_session_info') return json(res, 200, { message: { ...state.sessionInfo(user), csrf_token: session.csrf } })
    const handler = state.api[name]
    if (!handler) return fail(res, 404, 'DoesNotExistError', `Method ${name} not found`)
    try {
      return json(res, 200, { message: handler(user, args) })
    } catch (e) {
      if (e.http) return fail(res, e.http, e.excType, e.message)
      throw e
    }
  }

  function staticFile(res, file) {
    if (!file.startsWith(buildDir) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404)
      return res.end('Not found')
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' })
    res.end(readFileSync(file))
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    try {
      if (url.pathname === '/__mock/reset' && req.method === 'POST') {
        // Tests start from the demo data again (and everybody is signed out).
        state = createState({ password })
        sessions.clear()
        return json(res, 200, { ok: true })
      }
      if (url.pathname.startsWith('/api/method/')) return await api(req, res, url)
      if (url.pathname === '/codelab' || url.pathname.startsWith('/codelab/')) {
        // Like www/codelab.html: the built page with its relative asset paths pointed at /assets/codelab/frontend/.
        const html = readFileSync(join(buildDir, 'index.html'), 'utf8').replace(/(src|href)="\.\//g, '$1="/assets/codelab/frontend/')
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' })
        return res.end(html)
      }
      if (url.pathname.startsWith('/assets/codelab/frontend/')) {
        return staticFile(res, normalize(join(buildDir, url.pathname.slice('/assets/codelab/frontend/'.length))))
      }
      if (url.pathname === '/login' || url.pathname === '/') {
        res.writeHead(200, { 'Content-Type': MIME['.html'] })
        return res.end('<!doctype html><title>Frappe</title><h1 id="frappe-page">Frappe site page</h1>')
      }
      res.writeHead(404)
      res.end('Not found')
    } catch (e) {
      console.error(e)
      fail(res, 500, 'ServerError', String(e.message))
    }
  })

  return { server, password, sessions }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8000)
  const { server, password } = createMockServer()
  server.listen(port, () => {
    console.log(`mock Frappe on http://localhost:${port}/codelab`)
    if (!process.env.MOCK_PASSWORD) console.log(`password for every mock user: ${password}`)
  })
}
