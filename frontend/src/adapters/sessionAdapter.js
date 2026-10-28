// Who is using the app. `@backend` is chosen at build time (see lessonAdapter.js).
//   getSession() -> Promise<{ user, fullName, roles, role, image, local }>   rejects with kind 'auth' for a guest
//   login(usr, pwd) -> Promise<session>   (Frappe only; rejects with an ApiError)
//   logout()     -> Promise<void>
//   clearSession() forgets the cached user
//   mode: 'frappe' | 'local';  links: { desk, passwordReset, siteHome };  onSessionLost(fn) -> unsubscribe
//   changePassword(old, new) -> Promise<session>   replace the password (a new account must do this first); local mode: nothing
//   switchInstitute(name) -> Promise<session>   change the active institute (the server checks it); local mode: nothing
//   saveLanguage(code) -> Promise<void>   remember the language on the user (Frappe) / nothing (local)
// Local mode: getSession() is always the demo learner (local: true) and there is no login.
export * from '@backend/session.js'
