import { useEffect } from 'react'
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { formatNumber } from '../i18n/format.js'
import Mascot from '../mascot/Mascot.jsx'
import Card from '../ui/Card.jsx'
import BadgeShelf from './BadgeShelf.jsx'
import LevelPath from './LevelPath.jsx'
import { useRewards } from './RewardsContext.jsx'
import './rewards.css'

/** The student's own stars, level path and badges (on the home page). A teacher can switch the whole section off for a class. */
export default function RewardsSection({ courseTitles }) {
  const { t } = useTranslation()
  const { rewards } = useRewards()
  const { hash } = useLocation()
  // the top bar's "★ 42 · Level 3" link comes here
  useEffect(() => {
    if (hash === '#rewards' && rewards?.enabled) document.getElementById('rewards')?.scrollIntoView({ block: 'start' })
  }, [hash, rewards?.enabled])
  if (!rewards) return null
  if (!rewards.enabled) return null // switched off for the class: nothing is shown, not even a gap
  const { level, stars, points, badges } = rewards
  const next = level.to === null ? t('rewards.topLevel') : t('rewards.toNext', { points: formatNumber(level.to - level.points), n: level.level + 1 })
  return (
    <section aria-labelledby="rewards-title" id="rewards" className="rw-section">
      <div className="section-head"><h2 id="rewards-title">{t('rewards.title')}</h2></div>
      <Card padding="lg" className="rw-card">
        <div className="rw-summary">
          <Mascot mood={rewards.tasks === 0 ? 'wave' : 'happy'} size={88} />
          <div className="rw-summary-text">
            <p className="rw-level">{t('rewards.levelLabel', { n: level.level, name: t(`rewards.levelName.${level.level}`) })}</p>
            <div className="rw-meter" role="progressbar" aria-label={t('rewards.progressLabel')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={level.percent}>
              <span className="ds-grow" style={{ inlineSize: `${level.percent}%` }} />
            </div>
            <p className="muted">{next}</p>
          </div>
          <div className="rw-totals">
            <span className="rw-total"><Star size={20} aria-hidden="true" className="rw-star is-on" /><strong>{formatNumber(stars)}</strong> {t('rewards.starsWord', { count: stars })}</span>
            <span className="rw-total"><strong>{formatNumber(points)}</strong> {t('rewards.pointsWord', { count: points })}</span>
          </div>
        </div>
        <LevelPath level={level} />
        <h3 className="rw-sub">{t('rewards.badges')} <span className="muted">({formatNumber(badges.length)})</span></h3>
        <BadgeShelf badges={badges} courseTitles={courseTitles} />
        <p className="muted rw-how">{t('rewards.how')}</p>
      </Card>
    </section>
  )
}
