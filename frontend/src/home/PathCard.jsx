import { useTranslation } from 'react-i18next'
import { ArrowRight, BookOpen, Clock } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatHours } from '../courses/format.js'
import { gradeBandOf, levelToOpen } from '../courses/paths.js'
import { levelName, pathDescription, pathTitle } from '../courses/pathText.js'
import Badge from '../ui/Badge.jsx'
import Card from '../ui/Card.jsx'
import CourseIcon from '../ui/CourseIcon.jsx'
import ProgressBar from '../ui/ProgressBar.jsx'

/**
 * One learning path (for example Python) as one card that looks like any other course card. It opens the path page,
 * where each level is a course card of its own. Levels are advice: nothing is locked.
 */
export default function PathCard({ path, levels }) {
  const { t } = useTranslation()
  const first = levels[0]
  const open = levelToOpen(levels)
  const title = pathTitle(path, t)
  const started = levels.some((c) => c.status !== 'not_started')
  const tasks = levels.reduce((n, c) => n + c.taskCount, 0)
  const done = levels.reduce((n, c) => n + c.completedTasks, 0)
  const percent = tasks ? Math.round((100 * done) / tasks) : 0
  const hours = levels.reduce((n, c) => n + (c.estimatedHours || 0), 0)
  const label = started ? t('paths.continueLevel', { level: levelName(open.level, t) }) : t('paths.chooseLevel')
  return (
    <Card as="article" accent={first.accentColor} interactive className="course-card is-catalogue path-card" padding="md" data-path={path}>
      <div className="course-card-top">
        <CourseIcon name={first.icon} accent={first.accentColor} />
      </div>
      <h3 className="course-card-title">
        <Link to={`/path/${path}`} className="stretched">
          {title}
          <span className="ds-sr-only"> ({t('paths.pathBadge')}: {levels.map((c) => c.title).join(', ')})</span>
        </Link>
      </h3>
      <p className="course-card-desc">{pathDescription(path, t) || first.description}</p>
      <div className="course-card-badges">
        <Badge>{gradeBandOf(levels)}</Badge>
        <Badge tone="accent">{first.category}</Badge>
        <Badge>{t('paths.pathBadge')}</Badge>
      </div>
      <p className="course-card-meta">
        <span><BookOpen size={14} aria-hidden="true" /> {t('paths.levelCount', { count: levels.length })}</span>
        {hours > 0 && <span><Clock size={14} aria-hidden="true" /> {formatHours(hours, t)}</span>}
      </p>
      <div className="course-card-foot">
        {started && (
          <div className="course-card-progress">
            <ProgressBar value={percent} label={t('courses.progressOf', { title })} size="sm" />
            <span>{t('courses.tasksOf', { done, total: tasks })}</span>
          </div>
        )}
        <span className="course-card-cta" aria-hidden="true">
          {label} <ArrowRight size={16} className="ds-icon-flip" />
        </span>
      </div>
    </Card>
  )
}
