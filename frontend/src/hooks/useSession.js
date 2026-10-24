import { useEffect, useState } from 'react'
import { getSession } from '../adapters/sessionAdapter.js'

/**
 * Who is logged in. `ready` is false until we know; in local mode the session is always null and
 * ready at once. A logged-out visitor on Frappe is sent to the login page by the API layer.
 */
export function useSession() {
  const [state, setState] = useState({ ready: false, session: null, error: null })
  useEffect(() => {
    let alive = true
    getSession().then(
      (session) => alive && setState({ ready: true, session, error: null }),
      (e) => alive && setState({ ready: false, session: null, error: e.kind === 'auth' ? null : e.message }),
    )
    return () => {
      alive = false
    }
  }, [])
  return state
}
