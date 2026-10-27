import { useTranslation } from 'react-i18next'
import { ArrowRight, BookOpen } from 'lucide-react'
import { Link } from 'react-router-dom'
import { levelToOpen } from '../courses/paths.js'
import { pathDescription, pathTitle } from '../courses/pathText.js'
import Badge from '../ui/Badge.jsx'
import Card from '../ui/Card.jsx'
import CourseIcon from '../ui/CourseIcon.jsx'
import { actionLabel } from './CourseCard.jsx'

/**
 * One learning path (for example Python) as one card, with a link to each of its levels. The title is the stretched link to the level to
 * open next; the level links sit above it. Levels are advice: every level link is always open, and each course keeps its own progress.
 */
export default function PathCard({ path, levels }) {
  const { t } = useTranslation()
  const open = levelToOpen(levels)
  const first = levels[0]
  const title = pathTitle(path, t)
  const action = actionLabel(open, t)
  return (
    <Card as="article" accent={first.accentColor} interactive className="course-card path-card" padding="md" data-path={path}>
      <div className="course-card-top">
        <CourseIcon name={first.icon} accent={first.accentColor} />
        <Badge tone="accent">{t('paths.pathBadge')}</Badge>
      </div>
      <h3 className="course-card-title">
        <Link to={`/course/${open.slug}`} className="stretched">
          {title}
          <span className="ds-sr-only"> ({t('paths.openLevel', { level: t(`paths.level.${open.level}`, { defaultValue: open.level }), action })})</span>
        </Link>
      </h3>
      <p className="course-card-desc">{pathDescription(path, t) || first.description}</p>
      <ul className="path-levels" aria-label={t('paths.levels')}>
        {levels.map((c) => (
          <li key={c.slug}>
            <Link to={`/course/${c.slug}`} className={`path-level is-${c.status}`} data-level={c.level}>
              <span className="path-level-name">{t(`paths.level.${c.level}`, { defaultValue: c.level })}</span>
              {c.gradeBand && <span className="path-level-grades">{c.gradeBand}</span>}
              <span className="path-level-progress">
                {c.status === 'completed' ? t('courses.completedBadge') : c.status === 'in_progress' ? t('paths.percentDone', { percent: c.percent }) : t('courses.lesson', { count: c.lessonCount })}
              </span>
              <span className="ds-sr-only"> — {c.title}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="course-card-meta">
        <span><BookOpen size={14} aria-hidden="true" /> {t('paths.courseCount', { count: levels.length })}</span>
      </p>
      <div className="course-card-foot">
        <span className="course-card-cta" aria-hidden="true">
          {action} {t(`paths.level.${open.level}`, { defaultValue: open.title })} <ArrowRight size={16} className="ds-icon-flip" />
        </span>
      </div>
    </Card>
  )
}
