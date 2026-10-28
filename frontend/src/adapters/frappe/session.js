// Session helpers for the Frappe backend: who is logged in, logging in and logging out.
// Login uses Frappe's own /api/method/login (session cookie + CSRF), so the app never needs the desk.
import { ApiError, clearCsrfToken, deskUrl, get, onUnauthorized, passwordResetUrl, post, postMethod, siteHomeUrl, sitePrefix } from './api.js'

let session = null

const asUrl = (path) => (path && path.startsWith('/') ? `${sitePrefix}${path}` : path || null)

/** Resolves to { user, fullName, roles, role, image, local: false }. Rejects with kind 'auth' (401) for a guest. */
export function getSession() {
  session ??= get('get_session').then(
    (info) => ({
      user: info.user,
      fullName: info.full_name,
      roles: info.roles,
      role: info.role,
      image: asUrl(info.image),
      language: info.language ?? null,
      mustChangePassword: Boolean(info.must_change_password), // still the temporary password: the app shows only the change-password page
      platformAdmin: Boolean(info.platform_admin),
      institute: info.institute ?? null, // { name, title }: the institute the person is working in (null for a platform admin who has not picked one)
      institutes: info.institutes ?? [], // [{ institute, title, roles: ['Teacher', ...], active }]
      local: false,
    }),
    (e) => {
      session = null
      throw e
    },
  )
  return session
}

/**
 * Change the institute the person works in. The server checks the membership and answers with the new session; nothing is decided here.
 * Resolves to the new session. Rejects with an ApiError (404 when there is no membership there).
 */
export async function switchInstitute(institute) {
  await post('switch_institute', { institute })
  session = null
  return getSession()
}

/** Replace the password (the server checks the old one). Resolves to the refreshed session. Rejects with an ApiError (401 = old password wrong). */
export async function changePassword(oldPassword, newPassword) {
  await post('change_password', { old_password: oldPassword, new_password: newPassword })
  session = null
  return getSession()
}

/** Forget everything about the current user (cached session, CSRF token). */
export function clearSession() {
  session = null
  clearCsrfToken()
}

/**
 * Log in with an email or username and a password. Resolves to the new session.
 * Rejects with an ApiError: 401 = wrong details (or a locked / disabled account), 'network' = offline, ...
 */
export async function login(usr, pwd) {
  clearSession()
  const payload = await postMethod('login', { usr, pwd }, { csrf: 'optional', auth: false, raw: true })
  if (payload?.verification || payload?.tmp_id) {
    // Two-factor accounts need a second screen we do not have. Say so instead of looking logged in.
    await logout()
    throw new ApiError('permanent', 'This account uses two-step verification. Ask your administrator to turn it off for Code Lab.', 403)
  }
  try {
    return await getSession()
  } catch (e) {
    // The password was right, but this account has no Code Lab role: not a login error.
    if (e?.status === 403) e.noAccess = true
    throw e
  }
}

export async function logout() {
  try {
    await postMethod('logout', undefined, { auth: false })
  } catch {
    /* already logged out, or offline: either way this browser forgets the user */
  }
  clearSession()
}

/** 'frappe' = real accounts and a server; the app shows its login page. */
export const mode = 'frappe'

/** Where the links on the login page and in the user menu go (Frappe's own pages). */
export const links = { desk: deskUrl, passwordReset: passwordResetUrl, siteHome: siteHomeUrl }

/** fn() is called when the server says the session is gone (a 401 on a normal call). Returns an unsubscribe. */
export const onSessionLost = onUnauthorized

/** Store the language on the signed-in user's Frappe account. Rejects for a guest (the caller ignores that). */
export async function saveLanguage(language) {
  if (!session) return
  await post('set_language', { language })
}
