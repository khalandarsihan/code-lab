import { useEffect } from 'react'
import { useAuth } from '../auth/AuthContext.jsx'
import { setPrefsUser } from './prefs.js'

/** Loads the signed-in person's own display choices (and the device's when nobody is signed in). Renders nothing. */
export default function PrefsSync() {
  const { status, session } = useAuth()
  const user = status === 'authed' ? session.user : null
  useEffect(() => {
    setPrefsUser(user)
  }, [user])
  return null
}
