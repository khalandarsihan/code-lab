// Turns what went wrong while signing in into a sentence a student can act on.
// Pass the `t` of react-i18next for the active language; without it the English text is returned.
import { plainT } from '../i18n/plain.js'

/** Checks the form before anything is sent. Returns { usr?, pwd? } messages; empty when fine. */
export function validateLogin({ usr, pwd }, t = plainT) {
  const errors = {}
  if (!usr || !usr.trim()) errors.usr = t('login.errUser')
  if (!pwd) errors.pwd = t('login.errPassword')
  return errors
}

/**
 * err is an ApiError { kind: 'network' | 'auth' | 'retry' | 'permanent', status, message } from the login call.
 * The server's own words are used only for cases where they help (a locked or switched-off account).
 */
export function loginErrorMessage(err, t = plainT) {
  if (!err) return null
  const server = String(err.message ?? '')
  if (err.kind === 'network') return t('login.errNetwork')
  if (err.status === 429) return t('login.errTooMany')
  if (err.kind === 'retry') return t('login.errServer')
  if (/two-step|two-factor|verification/i.test(server)) return server
  if (/locked/i.test(server)) return t('login.errLocked', { message: server.replace(/\.$/, '') })
  if (/disabled|not enabled|inactive/i.test(server) && !/invalid|incorrect/i.test(server)) return t('login.errDisabled')
  if (err.status === 401) {
    // Frappe words a wrong password several ways ("Invalid login credentials", "Incorrect User or Password"...).
    // Anything else it says on a 401 (login hours, IP rules) is already a plain sentence worth showing.
    return !server || /invalid|incorrect|password|credential|login failed|authentication/i.test(server) ? t('login.errWrong') : server
  }
  if (err.status === 400) return t('login.errStale')
  if (err.status === 403) return t('login.errNoAccess')
  return server || t('login.errGeneric')
}
