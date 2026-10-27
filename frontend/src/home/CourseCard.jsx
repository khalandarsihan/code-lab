import { useTranslation } from 'react-i18next'
import { ArrowRight, BookOpen, Clock } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatHours } from '../courses/format.js'
import Badge from '../ui/Badge.jsx'
import Card from '../ui/Card.jsx'
import CourseIcon from '../ui/CourseIcon.jsx'
import ProgressBar from '../ui/ProgressBar.jsx'
import ProgressRing from '../ui/ProgressRing.jsx'

export const actionLabel = (course, t) => (course.status === 'completed' ? t('courses.review') : course.status === 'in_progress' ? t('courses.continue') : t('courses.start'))

/**
 * One course. variant 'progress' (My courses: a ring and "x of y tasks") or 'catalogue' (description and badges).
 * The title is the one link; it is stretched over the whole card so the card is a single tab stop.
 */
export default function CourseCard({ course, variant = 'catalogue' }) {
  const { t } = useTranslation()
  const action = actionLabel(course, t)
  const started = course.status !== 'not_started'
  return (
    <Card as="article" accent={course.accentColor} interactive className={`course-card is-${variant}`} padding="md">
      <div className="course-card-top">
        <CourseIcon name={course.icon} accent={course.accentColor} />
        {variant === 'progress' && <ProgressRing value={course.percent} label={t('courses.complete', { title: course.title, percent: course.percent })} />}
      </div>
      <h3 className="course-card-title">
        <Link to={`/course/${course.slug}`} className="stretched">
          {course.title}
          <span className="ds-sr-only"> ({action})</span>
        </Link>
      </h3>
      {variant === 'catalogue' && <p className="course-card-desc">{course.description}</p>}
      <div className="course-card-badges">
        {course.gradeBand && <Badge>{course.gradeBand}</Badge>}
        <Badge tone="accent">{course.category}</Badge>
        {course.status === 'completed' && <Badge tone="success">{t('courses.completedBadge')}</Badge>}
      </div>
      <p className="course-card-meta">
        <span><BookOpen size={14} aria-hidden="true" /> {t('courses.lesson', { count: course.lessonCount })}</span>
        {course.estimatedHours > 0 && <span><Clock size={14} aria-hidden="true" /> {formatHours(course.estimatedHours, t)}</span>}
      </p>
      <div className="course-card-foot">
        {started && (
          <div className="course-card-progress">
            <ProgressBar value={course.percent} label={t('courses.progressOf', { title: course.title })} size="sm" />
            <span>{t('courses.tasksOf', { done: course.completedTasks, total: course.taskCount })}</span>
          </div>
        )}
        <span className="course-card-cta" aria-hidden="true">
          {action} <ArrowRight size={16} className="ds-icon-flip" />
        </span>
      </div>
    </Card>
  )
}
