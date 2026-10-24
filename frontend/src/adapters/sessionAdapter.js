// Who is using the app. Local mode has no accounts (getSession() resolves to null).
//   getSession() -> Promise<{ user, fullName, roles } | null>
//   logout()     -> Promise<void>
export * from '@backend/session.js'
