import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import UserMenu from '../layout/UserMenu.jsx'
import Timer from './Timer.jsx'
import './labBar.css'

/** The lab's top bar: breadcrumb (Home > Course > Lesson), progress, timer, previous/next lesson and Back to course. */
export default function LabTopBar({ course, lesson, taskIndex, passedCount, getSeconds, onOpenLessons, prevLesson, nextLesson }) {
  const courseHref = course ? `/course/${course.slug}` : '/courses'
  return (
    <header className="topbar">
      <div className="topbar-title">
        <nav aria-label="Breadcrumb" className="breadcrumb lab-crumbs">
          <Link to="/home">Home</Link>
          <span aria-hidden="true"> › </span>
          <Link to={courseHref}>{course?.title ?? '…'}</Link>
          <span aria-hidden="true"> › </span>
          <span aria-current="page">{lesson?.title ?? 'Loading'}</span>
        </nav>
        <h1>{lesson?.title ?? 'Code Lab'}</h1>
      </div>
      <div className="topbar-right">
        {lesson && (
          <div className="progress-chip" aria-label={`Task ${taskIndex + 1} of ${lesson.tasks.length}`}>
            <span>Task {taskIndex + 1} of {lesson.tasks.length}</span>
            <span
              className="progress-bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={lesson.tasks.length}
              aria-valuenow={passedCount}
              aria-label="Tasks completed"
            >
              <span style={{ width: `${(passedCount / lesson.tasks.length) * 100}%` }} />
            </span>
          </div>
        )}
        {lesson && <Timer getSeconds={getSeconds} />}
        <nav aria-label="Lessons" className="lab-lesson-nav">
          {prevLesson && (
            <Link className="btn btn-small" to={`/course/${course.slug}/lesson/${encodeURIComponent(prevLesson.id)}`} title={`Previous lesson: ${prevLesson.title}`}>
              <ChevronLeft size={16} aria-hidden="true" className="ds-icon-flip" /> Previous lesson
            </Link>
          )}
          {nextLesson && (
            <Link className="btn btn-small" to={`/course/${course.slug}/lesson/${encodeURIComponent(nextLesson.id)}`} title={`Next lesson: ${nextLesson.title}`}>
              Next lesson <ChevronRight size={16} aria-hidden="true" className="ds-icon-flip" />
            </Link>
          )}
          <button className="btn btn-small" onClick={onOpenLessons}>Lessons</button>
          <Link className="btn btn-primary btn-small" to={courseHref}>
            <ArrowLeft size={16} aria-hidden="true" className="ds-icon-flip" /> Back to course
          </Link>
        </nav>
        <UserMenu compact />
      </div>
    </header>
  )
}
