import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { formatNumber } from '../i18n/format.js'
import { useRewards } from './RewardsContext.jsx'
import './rewards.css'

/** "★ 42 · Level 3" in the top bar, a link to the rewards on the home page. Nothing for teachers or when rewards are switched off. */
export default function RewardsChip() {
  const { t } = useTranslation()
  const { rewards } = useRewards()
  if (!rewards?.enabled) return null
  return (
    <Link to="/home#rewards" className="rw-chip" title={t('rewards.chipLabel', { stars: rewards.stars, level: rewards.level.level, name: t(`rewards.levelName.${rewards.level.level}`) })}>
      <Star size={16} aria-hidden="true" className="rw-star is-on" />
      <span>{formatNumber(rewards.stars)}<span className="ds-sr-only"> {t('rewards.starsWord', { count: rewards.stars })}</span></span>
      <span className="rw-chip-level">{t('rewards.levelShort', { n: rewards.level.level })}</span>
    </Link>
  )
}
