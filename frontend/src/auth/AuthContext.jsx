import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { clearSession, getSession, login as doLogin, logout as doLogout, mode, onSessionLost, saveLanguage, switchInstitute as doSwitch } from '../adapters/sessionAdapter.js'
import i18n, { isSupported, setLanguage } from '../i18n/index.js'

const AuthContext = createContext(null)

// Things this browser keeps about the person who was using it. (Unsent attempts and drafts are kept per
// user on purpose: they are sent / restored when the same person signs in again.)
const LOCAL_KEYS = ['codelab.lastLesson']
function forgetLocalState() {
  for (const key of LOCAL_KEYS) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* storage blocked: nothing to forget */
    }
  }
}

function stateFromError(e) {
  if (e?.kind === 'auth') return { status: 'guest', session: null, error: null }
  if (e?.status === 403) return { status: 'denied', session: null, error: e.message }
  return { status: 'error', session: null, error: e?.message ?? 'Something went wrong.' }
}

/** Knows who is signed in. Reads the session once on start (the cookie keeps it across reloads). */
export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', session: null, error: null })

  const refresh = useCallback(() => {
    setState({ status: 'loading', session: null, error: null })
    return getSession().then(
      (session) => {
        // Reopening the app: the language saved on the account wins over this browser's copy.
        if (isSupported(session.language) && session.language !== i18n.language) setLanguage(session.language)
        setState({ status: 'authed', session, error: null })
      },
      (e) => setState(stateFromError(e)),
    )
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  // The server says the session is gone (expired, signed out in another tab): show the login page.
  useEffect(
    () =>
      onSessionLost(() => {
        clearSession()
        setState((s) => (s.status === 'authed' ? { status: 'guest', session: null, error: null } : s))
      }),
    [],
  )

  const login = useCallback(async (usr, pwd) => {
    try {
      const session = await doLogin(usr, pwd)
      // Signing in: the language chosen on the login page is the person's choice, so it is saved on the account.
      if (!session.local && session.language !== i18n.language) await saveLanguage(i18n.language).catch(() => {})
      setState({ status: 'authed', session, error: null })
      return session
    } catch (e) {
      if (e?.noAccess) return void setState(stateFromError(e)) // signed in, but no Code Lab role: the guard explains
      throw e // an ApiError for the login page to explain
    }
  }, [])

  const logout = useCallback(async () => {
    await doLogout()
    forgetLocalState()
    setState({ status: 'guest', session: null, error: null })
  }, [])

  // The server changes the institute and returns the new session. Everything on screen was loaded for the old institute, so the app
  // starts again from the new session's home page instead of trying to patch what is already shown.
  const switchInstitute = useCallback(async (institute, to = '/') => {
    const session = await doSwitch(institute)
    window.location.hash = `#${to}`
    window.location.reload()
    return session
  }, [])

  const value = useMemo(() => ({ ...state, mode, login, logout, refresh, switchInstitute }), [state, login, logout, refresh, switchInstitute])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
