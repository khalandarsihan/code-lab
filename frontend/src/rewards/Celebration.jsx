import { useEffect } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import Mascot from '../mascot/Mascot.jsx'
import { badgeName } from './BadgeShelf.jsx'
import BadgeIcon from './BadgeIcon.jsx'
import './rewards.css'

const CONFETTI = ['#f472b6', '#fbbf24', '#60a5fa', '#4ade80', '#c084fc', '#fb923c']

/**
 * A small card that says what the last check earned: stars, a new badge, a new level. It is polite (screen readers wait for a
 * pause), goes away by itself and can be closed. Bit hops and confetti falls only for a badge or a new level, and only when
 * motion is not reduced. Nothing here is shown for a failed check.
 */
export default function Celebration({ celebration, onClose }) {
  const { t } = useTranslation()
  useEffect(() => {
    if (!celebration) return undefined
    const id = setTimeout(onClose, 8000)
    return () => clearTimeout(id)
  }, [celebration, onClose])
  return (
    <div className="ds-app rw-celebration-region" role="status" aria-live="polite">
      {celebration && (
        <div key={celebration.id} className="rw-celebration ds-enter">
          {(celebration.levelUp || celebration.badges.length > 0) && (
            <div className="ds-confetti" aria-hidden="true">
              {Array.from({ length: 16 }, (_, i) => (
                <i key={i} style={{ insetInlineStart: `${6 + i * 6}%`, '--c': CONFETTI[i % CONFETTI.length], '--d': `${(i % 5) * 0.08}s`, '--x': `${(i % 2 ? 1 : -1) * (10 + (i % 4) * 8)}px`, '--r': `${180 + i * 30}deg` }} />
              ))}
            </div>
          )}
          <Mascot mood="cheer" size={72} />
          <div className="rw-celebration-text">
            <p className="rw-celebration-title">{celebration.levelUp ? t('rewards.celebrate.level', { n: celebration.levelUp, name: t(`rewards.levelName.${celebration.levelUp}`) }) : t('rewards.celebrate.nice')}</p>
            {celebration.stars > 0 && <p>{t('rewards.celebrate.stars', { count: celebration.stars })}</p>}
            {celebration.badges.map((b) => (
              <p key={`${b.badge}|${b.ref ?? ''}`} className="rw-celebration-badge">
                <BadgeIcon badge={b.badge} size={28} /> {t('rewards.celebrate.badge', { name: badgeName(t, b) })}
              </p>
            ))}
          </div>
          <button type="button" className="ds-icon-button" aria-label={t('common.dismiss')} onClick={onClose}><X size={16} aria-hidden="true" /></button>
        </div>
      )}
    </div>
  )
}
