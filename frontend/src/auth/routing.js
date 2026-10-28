// Who may see which page, and where everyone goes. Plain functions (no React) so they are easy to test.
//
//   status   'loading' | 'guest' | 'authed' | 'denied' (logged in, no Code Lab role) | 'error' (server unreachable)
//   session  { role: 'student' | 'teacher' | 'admin', local, ... } when authed

export const LOGIN_PATH = '/login'
export const CHANGE_PASSWORD_PATH = '/change-password'

/** Where a role lands after signing in: students on their home, teachers and admins on the teacher home. */
export const roleHome = (role) => (role === 'teacher' || role === 'admin' ? '/teacher' : role === 'manager' ? '/admin/certificates' : '/home')

export const isTeacherRole = (role) => role === 'teacher' || role === 'admin'

export const isTeacherArea = (pathname) => pathname === '/teacher' || pathname.startsWith('/teacher/')

export const CERTIFICATE_MANAGER_ROLE = 'Code Lab Certificate Manager'

/** Admins (System Manager) and Certificate Managers approve, revoke and reissue certificates. The server decides again on every call. */
export const canManageCertificates = (session) =>
  Boolean(session) && !session.local && (session.role === 'admin' || session.role === 'manager' || (session.roles ?? []).includes(CERTIFICATE_MANAGER_ROLE))

/** Institute management: /admin/institutes is for the platform admin, /admin/institute for an institute admin (and the platform admin). */
export const isPlatformArea = (pathname) => pathname === '/admin/institutes' || pathname.startsWith('/admin/institutes/')
export const isInstituteAdminArea = (pathname) => pathname === '/admin/institute' || pathname.startsWith('/admin/institute/')
export const canManageInstitutes = (session) => Boolean(session) && !session.local && Boolean(session.platformAdmin)
export const canAdministerInstitute = (session) => Boolean(session) && !session.local && session.role === 'admin' && Boolean(session.institute)

export const isManagerArea = (pathname) => pathname === '/admin' || pathname.startsWith('/admin/')

/** The public verification page: it needs no sign-in, so the route guard does not wrap it. */
export const isPublicPath = (pathname) => pathname.startsWith('/verify/')

/** Only same-app paths may be returned to after login ("//evil.example", "https://…" and "/login" are not). */
export function safeNext(next) {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null
  if (next === LOGIN_PATH || next.startsWith(`${LOGIN_PATH}?`) || next.startsWith(`${LOGIN_PATH}/`)) return null
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(next)) return null
  return next
}

/** /login?next=<where the guest was going> */
export function loginPathFor(pathname, search = '') {
  const target = `${pathname}${search}`
  const next = safeNext(target)
  return next && next !== '/' ? `${LOGIN_PATH}?next=${encodeURIComponent(next)}` : LOGIN_PATH
}

function nextFromSearch(search) {
  try {
    return safeNext(new URLSearchParams(search).get('next'))
  } catch {
    return null
  }
}

/**
 * What the route guard does for this visitor and this page:
 *   { action: 'wait' | 'allow' | 'denied' | 'error' } or { action: 'redirect', to }
 */
export function decide({ status, session, pathname, search = '' }) {
  if (status === 'loading') return { action: 'wait' }
  if (status === 'error') return { action: 'error' }
  if (status === 'denied') return { action: 'denied' }

  if (status === 'guest') {
    if (pathname === LOGIN_PATH) return { action: 'allow' }
    return { action: 'redirect', to: loginPathFor(pathname, search) }
  }

  // authed. A person who still has the temporary password may see only the page that changes it.
  if (!session.local && session.mustChangePassword) {
    return pathname === CHANGE_PASSWORD_PATH ? { action: 'allow' } : { action: 'redirect', to: CHANGE_PASSWORD_PATH }
  }
  if (pathname === CHANGE_PASSWORD_PATH) return { action: 'redirect', to: session.local ? '/home' : roleHome(session.role) }
  const home = session.local ? '/home' : roleHome(session.role)
  if (pathname === LOGIN_PATH) return { action: 'redirect', to: (!session.local && nextFromSearch(search)) || home }
  if (pathname === '/') return { action: 'redirect', to: home }
  if (isTeacherArea(pathname) && (session.local || !isTeacherRole(session.role))) {
    return { action: 'redirect', to: session.role === 'manager' && !session.local ? home : '/home' }
  }
  if (isPlatformArea(pathname) && !canManageInstitutes(session)) return { action: 'redirect', to: home }
  if (isInstituteAdminArea(pathname) && !canAdministerInstitute(session)) return { action: 'redirect', to: home }
  if (isManagerArea(pathname) && !isPlatformArea(pathname) && !isInstituteAdminArea(pathname) && !canManageCertificates(session)) {
    return { action: 'redirect', to: home }
  }
  return { action: 'allow' }
}
