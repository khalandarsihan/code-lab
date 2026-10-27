// fetch wrapper for the Code Lab API on a Frappe site. Uses the session cookie and the CSRF token.
//
// Errors are ApiError with a `kind` that tells callers what to do:
//   'network'   the request never got an answer (offline, server down)        -> retry later
//   'auth'      401: not logged in (the app is told through onUnauthorized and shows its login page) -> keep the data, retry after login
//   'retry'     429 / 5xx / 408                                                 -> retry later
//   'permanent' any other 4xx: the server understood and said no               -> do not retry

export class ApiError extends Error {
  constructor(kind, message, status = 0) {
    super(message)
    this.kind = kind
    this.status = status
  }
}

/** Path prefix when the site is served under a sub-path (e.g. /school/codelab). Normally ''. */
export const sitePrefix =
  import.meta.env?.VITE_FRAPPE_PREFIX ?? (globalThis.location?.pathname.match(/^(.*?)\/(?:codelab|verify)(?:\/|$)/)?.[1] ?? '')

/** Frappe's own pages (the desk, its password reset). The React app has its own login page. */
export const deskUrl = `${sitePrefix}/app`
export const passwordResetUrl = `${sitePrefix}/login#forgot`
export const siteHomeUrl = `${sitePrefix}/`

// A 401 on a normal call means the session ended (or never existed): the app shows its login page.
let unauthorizedHandler = null
export function onUnauthorized(fn) {
  unauthorizedHandler = fn
  return () => {
    if (unauthorizedHandler === fn) unauthorizedHandler = null
  }
}

/** Frappe puts the readable message in `_server_messages` (JSON inside JSON) or in `exception`. */
export function messageFrom(payload, fallback) {
  try {
    const msgs = JSON.parse(payload?._server_messages ?? '[]')
    const first = msgs.length ? JSON.parse(msgs[0]).message : null
    if (first) return String(first).replace(/<[^>]+>/g, '')
  } catch {
    /* fall through */
  }
  const exc = typeof payload?.exception === 'string' ? payload.exception.split(': ').slice(1).join(': ') : ''
  return exc || fallback
}

function kindFor(status) {
  if (status === 401) return 'auth'
  if (status === 408 || status === 429 || status >= 500) return 'retry'
  return 'permanent'
}

let csrf = null
let csrfLoading = null

async function loadCsrf(force = false) {
  if (force) csrf = null
  if (csrf) return csrf
  csrfLoading ??= request('GET', 'codelab.api.get_session_info', undefined, { csrf: false })
    .then((info) => (csrf = info.csrf_token))
    .finally(() => (csrfLoading = null))
  return csrfLoading
}

export function setCsrfToken(token) {
  csrf = token
}

/** Forget the token (on logout): the next user gets their own. */
export function clearCsrfToken() {
  csrf = null
  csrfLoading = null
}

// `csrf`: true = always send the token (fetching it if needed), 'optional' = send it only if we have one
// (the login call: a guest has no token yet), false = never. `auth: false` = a 401 is an answer, not a lost session.
async function request(
  httpMethod,
  method,
  args,
  { csrf: useCsrf = httpMethod !== 'GET', retried = false, auth = true, raw = false } = {},
) {
  const url = `${sitePrefix}/api/method/${method}`
  const headers = { Accept: 'application/json' }
  let target = url
  let body
  if (httpMethod === 'GET') {
    const qs = new URLSearchParams(Object.entries(args ?? {}).filter(([, v]) => v != null))
    if ([...qs].length) target += `?${qs}`
  } else {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(args ?? {})
  }
  if (useCsrf === true) headers['X-Frappe-CSRF-Token'] = await loadCsrf()
  else if (useCsrf === 'optional' && csrf) headers['X-Frappe-CSRF-Token'] = csrf

  let res
  try {
    res = await fetch(target, { method: httpMethod, headers, body, credentials: 'same-origin' })
  } catch (e) {
    throw new ApiError('network', 'You seem to be offline.')
  }

  let payload = null
  try {
    payload = await res.json()
  } catch {
    /* not JSON (proxy error page, ...) */
  }

  if (res.ok) return raw ? payload : payload?.message
  // The CSRF token goes stale when the session is renewed: fetch a new one and try once more.
  if (res.status === 400 && payload?.exc_type === 'CSRFTokenError' && useCsrf && !retried) {
    await loadCsrf(true).catch(() => {})
    return request(httpMethod, method, args, { csrf: useCsrf === true ? true : 'optional', retried: true, auth, raw })
  }
  if (res.status === 401 && auth) unauthorizedHandler?.()
  throw new ApiError(kindFor(res.status), messageFrom(payload, `The server said no (${res.status}).`), res.status)
}

// get('list_lessons') calls codelab.api.list_lessons. postMethod takes a full dotted name (e.g. 'logout').
export const get = (method, args) => request('GET', `codelab.api.${method}`, args)
export const post = (method, args) => request('POST', `codelab.api.${method}`, args)
export const postMethod = (fullName, args, options) => request('POST', fullName, args, options)
