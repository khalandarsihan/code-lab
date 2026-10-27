import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { getRewards } from '../adapters/rewardsAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { isTeacherRole } from '../auth/routing.js'
import { play, setSoundAllowed } from '../prefs/sound.js'
import Celebration from './Celebration.jsx'
import { rewardsDelta } from './rules.js'

const RewardsContext = createContext(null)

/**
 * Keeps the student's stars, level and badges, and celebrates when a check earns something new.
 * Teachers and admins have none of this. If the teacher switched rewards off for the class, `rewards.enabled` is false and
 * nothing is shown or played.
 */
export function RewardsProvider({ children }) {
  const { status, session } = useAuth()
  const user = status === 'authed' && !isTeacherRole(session.role) ? session.user : null
  const [rewards, setRewards] = useState(null)
  const [celebration, setCelebration] = useState(null)
  const last = useRef(null)
  const counter = useRef(0)

  const load = useCallback(async () => {
    const next = await getRewards()
    last.current = next
    setRewards(next)
    setSoundAllowed(next.soundAllowed)
    return next
  }, [])

  useEffect(() => {
    last.current = null
    setRewards(null)
    setCelebration(null)
    setSoundAllowed(true)
    if (user) load().catch(() => {}) // a missing display is better than a broken page
  }, [user, load])

  /** Call after a check was saved. Works out what it earned; celebrates when it was something. */
  const afterCheck = useCallback(async () => {
    if (!user) return null
    const before = last.current
    let next
    try {
      next = await load()
    } catch {
      return null
    }
    if (!before?.enabled || !next.enabled) return null
    const delta = rewardsDelta(before, next)
    if (!delta.stars && !delta.badges.length && !delta.levelUp) return null
    play(delta.levelUp ? 'levelUp' : delta.badges.length ? 'badge' : delta.stars >= 3 ? 'star' : 'success')
    setCelebration({ id: ++counter.current, ...delta, level: next.level.level })
    return delta
  }, [user, load])

  const api = useMemo(
    () => ({ rewards, refresh: load, afterCheck, celebrate: setCelebration, soundAllowed: rewards?.soundAllowed !== false }),
    [rewards, load, afterCheck],
  )
  return (
    <RewardsContext.Provider value={api}>
      {children}
      <Celebration celebration={celebration} onClose={() => setCelebration(null)} />
    </RewardsContext.Provider>
  )
}

export function useRewards() {
  return useContext(RewardsContext) ?? { rewards: null, refresh: async () => null, afterCheck: async () => null, celebrate() {}, soundAllowed: true }
}
