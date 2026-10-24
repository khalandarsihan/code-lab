// Turns what went wrong while signing in into a sentence a student can act on.

/** Checks the form before anything is sent. Returns { usr?, pwd? } messages; empty when fine. */
export function validateLogin({ usr, pwd }) {
  const errors = {}
  if (!usr || !usr.trim()) errors.usr = 'Enter your email or username.'
  if (!pwd) errors.pwd = 'Enter your password.'
  return errors
}

const WRONG_DETAILS = "That email or password isn't right. Check them and try again."

/**
 * err is an ApiError { kind: 'network' | 'auth' | 'retry' | 'permanent', status, message } from the login call.
 * The server's own words are used only for cases where they help (a locked or switched-off account).
 */
export function loginErrorMessage(err) {
  if (!err) return null
  const server = String(err.message ?? '')
  if (err.kind === 'network') return "We couldn't reach the server. Check your internet connection and try again."
  if (err.status === 429) return 'Too many tries. Wait a minute, then try again.'
  if (err.kind === 'retry') return 'The server had a problem. Please try again in a moment.'
  if (/two-step|two-factor|verification/i.test(server)) return server
  if (/locked/i.test(server)) return `${server.replace(/\.$/, '')}. Ask your teacher if you need help sooner.`
  if (/disabled|not enabled|inactive/i.test(server) && !/invalid|incorrect/i.test(server)) {
    return 'This account is switched off. Ask your teacher or administrator.'
  }
  if (err.status === 401) {
    // Frappe words a wrong password several ways ("Invalid login credentials", "Incorrect User or Password"…).
    // Anything else it says on a 401 (login hours, IP rules) is already a plain sentence worth showing.
    return !server || /invalid|incorrect|password|credential|login failed|authentication/i.test(server) ? WRONG_DETAILS : server
  }
  if (err.status === 400) return 'Your page is out of date. Reload it and try again.'
  if (err.status === 403) return "This account can't sign in here. Ask your teacher or administrator."
  return server || 'Something went wrong. Please try again.'
}
