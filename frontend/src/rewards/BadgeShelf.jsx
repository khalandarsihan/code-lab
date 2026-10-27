import { useTranslation } from 'react-i18next'
import BadgeIcon from './BadgeIcon.jsx'
import { BADGE_IDS } from './rules.js'
import './rewards.css'

const humanize = (slug) => slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

/** The name students see for a badge. A course badge carries the course (its title, or the slug made readable). */
export function badgeName(t, { badge, ref }, courseTitles = {}) {
  return badge === 'course' ? t('rewards.badge.course.name', { course: courseTitles[ref] ?? humanize(ref ?? '') }) : t(`rewards.badge.${badge}.name`)
}

/** Every badge: earned ones first, in colour; the rest locked with what to do to earn them. */
export default function BadgeShelf({ badges = [], courseTitles = {} }) {
  const { t } = useTranslation()
  const earned = badges.map((b) => ({ ...b, earned: true }))
  const have = new Set(badges.map((b) => b.badge))
  const locked = BADGE_IDS.filter((id) => id !== 'course' && !have.has(id)).map((id) => ({ badge: id, ref: null, earned: false }))
  if (!have.has('course')) locked.push({ badge: 'course', ref: null, earned: false })
  return (
    <ul className="rw-shelf">
      {[...earned, ...locked].map((b) => (
        <li key={`${b.badge}|${b.ref ?? ''}`} className={`rw-shelf-item ${b.earned ? 'is-earned' : 'is-locked'}`}>
          <BadgeIcon badge={b.badge} earned={b.earned} />
          <span className="rw-shelf-text">
            <strong>{b.earned ? badgeName(t, b, courseTitles) : t(`rewards.badge.${b.badge}.${b.badge === 'course' ? 'lockedName' : 'name'}`)}</strong>
            <span>{t(`rewards.badge.${b.badge}.desc`)}</span>
            <span className="ds-sr-only">{b.earned ? t('rewards.earned') : t('rewards.locked')}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
