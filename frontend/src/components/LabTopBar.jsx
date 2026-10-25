import { useTranslation } from 'react-i18next'
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import UserMenu from '../layout/UserMenu.jsx'
import { hasTipSheet } from '../pages/parentTips.js'
import Timer from './Timer.jsx'
import './labBar.css'

/** The lab's top bar: breadcrumb (Home > Course > Lesson), progress, timer, previous/next lesson and Back to course. */
export default function LabTopBar({ course, lesson, taskIndex, passedCount, getSeconds, onOpenLessons, prevLesson, nextLesson }) {
  const { t } = useTranslation()
  const courseHref = course ? `/course/${course.slug}` : '/courses'
  return (
    <header className="topbar">
      <div className="topbar-title">
        <nav aria-label={t('lab.breadcrumb')} className="breadcrumb lab-crumbs">
          <Link to="/home">{t('nav.home')}</Link>
          <ChevronRight size={14} aria-hidden="true" className="ds-icon-flip crumb-sep" />
          <Link to={courseHref}>{course?.title ?? '…'}</Link>
          <ChevronRight size={14} aria-hidden="true" className="ds-icon-flip crumb-sep" />
          <span aria-current="page">{lesson?.title ?? 'Loading'}</span>
        </nav>
        <h1>{lesson?.title ?? 'Code Lab'}</h1>
      </div>
      <div className="topbar-right">
        {lesson && (
          <div className="progress-chip" aria-label={t('lab.taskOfLesson', { number: taskIndex + 1, count: lesson.tasks.length })}>
            <span>{t('lab.taskOfLesson', { number: taskIndex + 1, count: lesson.tasks.length })}</span>
            <span
              className="progress-bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={lesson.tasks.length}
              aria-valuenow={passedCount}
              aria-label={t('lab.tasksCompleted')}
            >
              <span style={{ width: `${(passedCount / lesson.tasks.length) * 100}%` }} />
            </span>
          </div>
        )}
        {lesson && <Timer getSeconds={getSeconds} />}
        <nav aria-label={t('lab.lessons')} className="lab-lesson-nav">
          {prevLesson && (
            <Link className="btn btn-small" to={`/course/${course.slug}/lesson/${encodeURIComponent(prevLesson.id)}`} title={t('lab.prevLessonTitle', { title: prevLesson.title })}>
              <ChevronLeft size={16} aria-hidden="true" className="ds-icon-flip" /> {t('lab.prevLesson')}
            </Link>
          )}
          {nextLesson && (
            <Link className="btn btn-small" to={`/course/${course.slug}/lesson/${encodeURIComponent(nextLesson.id)}`} title={t('lab.nextLessonTitle', { title: nextLesson.title })}>
              {t('lab.nextLesson')} <ChevronRight size={16} aria-hidden="true" className="ds-icon-flip" />
            </Link>
          )}
          {lesson && course && hasTipSheet(lesson.id) && (
            <Link className="btn btn-small" to={`/course/${course.slug}/lesson/${encodeURIComponent(lesson.id)}/parent-tips`}>{t('lab.parentTips')}</Link>
          )}
          <button className="btn btn-small" onClick={onOpenLessons}>{t('lab.lessons')}</button>
          <Link className="btn btn-primary btn-small" to={courseHref}>
            <ArrowLeft size={16} aria-hidden="true" className="ds-icon-flip" /> {t('lab.backToCourse')}
          </Link>
        </nav>
        <UserMenu compact />
      </div>
    </header>
  )
}
