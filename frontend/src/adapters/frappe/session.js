// Session helpers for the Frappe backend: who is logged in, and logging out.
import { get, postMethod, setCsrfToken, sitePrefix } from './api.js'

let session = null

/** Resolves to { user, fullName, roles }. A logged-out visitor is sent to /login?redirect-to=/codelab. */
export function getSession() {
  session ??= get('get_session_info').then(
    (info) => {
      setCsrfToken(info.csrf_token)
      return { user: info.user, fullName: info.full_name, roles: info.roles }
    },
    (e) => {
      session = null
      throw e
    },
  )
  return session
}

export async function logout() {
  try {
    await postMethod('logout')
  } catch {
    /* already logged out, or offline: either way go to the login page */
  }
  session = null
  globalThis.location.assign(`${sitePrefix}/login`)
}
