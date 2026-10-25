import { Lock } from 'lucide-react'
import { BADGE_LOOK, FALLBACK_LOOK } from './badges.js'
import './rewards.css'

/** A hexagon badge in the badge's accent colour (grey with a lock when not earned yet). Decorative: the name is next to it. */
export default function BadgeIcon({ badge, earned = true, size = 56 }) {
  const { icon: Icon } = BADGE_LOOK[badge] ?? FALLBACK_LOOK
  const accent = (BADGE_LOOK[badge] ?? FALLBACK_LOOK).accent
  return (
    <span className={`rw-badge ${earned ? 'is-earned' : 'is-locked'}`} data-accent={accent} style={{ inlineSize: size, blockSize: size }} aria-hidden="true">
      <svg viewBox="0 0 56 56" width={size} height={size}>
        <polygon points="28,3 50,15.5 50,40.5 28,53 6,40.5 6,15.5" className="rw-badge-shape" />
        <polygon points="28,8 45.5,18 45.5,38 28,48 10.5,38 10.5,18" className="rw-badge-inner" />
      </svg>
      <span className="rw-badge-glyph">{earned ? <Icon size={size * 0.42} /> : <Lock size={size * 0.34} />}</span>
    </span>
  )
}
