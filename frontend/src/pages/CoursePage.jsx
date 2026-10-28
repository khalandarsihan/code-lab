import { useTranslation } from 'react-i18next'
import { ArrowRight, BookOpen, CheckCircle2, Circle, Clock, Compass, ListChecks, PlayCircle } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { getCourse } from '../adapters/courseAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { formatHours } from '../courses/format.js'
import PathNav from '../courses/PathNav.jsx'
import { formatNumber } from '../i18n/format.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Breadcrumbs from '../layout/Breadcrumbs.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import CourseIcon from '../ui/CourseIcon.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import ProgressBar from '../ui/ProgressBar.jsx'
import ProgressRing from '../ui/ProgressRing.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import './pages.css'

export default function CoursePage() {
  const { t } = useTranslation()
  const { slug } = useParams()
  const { session } = useAuth()
  const teacher = session?.role === 'teacher' || session?.role === 'admin' // only teachers see the review notes
  const { status, data: course, error, reload } = useAsync(() => getCourse(slug), [slug])
  usePageTitle(course?.title ?? t('courses.title'))

  if (status === 'loading') return <CourseSkeleton />
  if (status === 'error') return <div className="page"><ErrorState message={errorText(error)} onRetry={reload} /></div>
  if (!course) {
    return (
      <div className="page">
        <EmptyState icon={<Compass size={28} />} title={t('courses.page.notFoundTitle')} action={<Button as={Link} to="/courses" variant="primary">{t('courses.page.seeAll')}</Button>}>
          {t('courses.page.notFound')}
        </EmptyState>
      </div>
    )
  }

  const next = course.lessons.find((l) => l.id === course.nextLessonId)
  const startLabel = course.status === 'completed' ? t('courses.page.reviewCourse') : course.started ? t('courses.continue') : t('courses.page.startCourse')
  return (
    <div className="page" data-accent={course.accentColor}>
      <Breadcrumbs items={[{ label: t('nav.home'), to: '/home' }, { label: t('courses.title'), to: '/courses' }, { label: course.title }]} />

      <header className="course-hero">
        <CourseIcon name={course.icon} accent={course.accentColor} tile={72} size={36} />
        <div className="course-hero-text">
          <h1>{course.title}</h1>
          <p>{course.description}</p>
          {course.curriculumTags?.length > 0 && (
            <ul className="course-tags" aria-label={t('courses.page.tagsLabel')}>
              {course.curriculumTags.map((tag) => <li key={tag}><Badge tone="neutral">{tag}</Badge></li>)}
            </ul>
          )}
          <div className="course-hero-badges">
            {course.gradeBand && <Badge>{course.gradeBand}</Badge>}
            <Badge tone="accent">{course.category}</Badge>
            <Badge icon={<BookOpen size={12} aria-hidden="true" />}>{t('courses.lesson', { count: course.lessonCount })}</Badge>
            <Badge icon={<ListChecks size={12} aria-hidden="true" />}>{t('courses.task', { count: course.taskCount })}</Badge>
            {course.estimatedHours > 0 && <Badge icon={<Clock size={12} aria-hidden="true" />}>{t('courses.page.about', { hours: formatHours(course.estimatedHours, t) })}</Badge>}
          </div>
          {next && (
            <div className="course-hero-cta">
              <Button as={Link} to={`/course/${course.slug}/lesson/${next.id}`} variant="primary" size="lg" iconEnd={<ArrowRight size={18} className="ds-icon-flip" />}>
                {startLabel}
              </Button>
            </div>
          )}
        </div>
        <div className="course-hero-progress">
          <ProgressRing value={course.percent} size={96} stroke={9} label={t('courses.complete', { title: course.title, percent: course.percent })} />
          <p>{t('courses.page.tasksDone', { done: formatNumber(course.completedTasks), total: formatNumber(course.taskCount) })}</p>
        </div>
      </header>

      <PathNav course={course} />

      {course.learningObjectives?.length > 0 && (
        <section aria-labelledby="learn" className="course-learn">
          <div className="section-head"><h2 id="learn">{t('courses.page.learn')}</h2></div>
          <Card padding="md">
            <ul>{course.learningObjectives.map((o) => <li key={o}>{o}</li>)}</ul>
            {course.curriculumTags?.length > 0 && <p className="muted course-tags-note">{t('courses.page.tagsNote')}</p>}
          </Card>
        </section>
      )}

      <section aria-labelledby="lessons">
        <div className="section-head"><h2 id="lessons">{t('courses.page.lessons')}</h2></div>
        {course.lessons.length === 0 ? (
          <Card><EmptyState icon={<BookOpen size={28} />} title={t('courses.page.noLessonsTitle')}>{t('courses.page.noLessons')}</EmptyState></Card>
        ) : (
          <ol className="lesson-list">
            {course.lessons.map((l, i) => <LessonRow key={l.id} lesson={l} index={i + 1} course={course} teacher={teacher} />)}
          </ol>
        )}
      </section>
    </div>
  )
}

function LessonRow({ lesson, index, course, teacher }) {
  const { t } = useTranslation()
  const done = lesson.status === 'completed'
  const started = lesson.status === 'in_progress'
  const label = done ? t('courses.review') : started ? t('courses.continue') : t('courses.start')
  const Icon = done ? CheckCircle2 : started ? PlayCircle : Circle
  return (
    <li>
      <Card interactive padding="md" className="lesson-row">
        <Icon size={28} className={`lesson-status is-${lesson.status}`} aria-hidden="true" />
        <div className="lesson-info">
          <h3>
            <Link className="stretched" to={`/course/${course.slug}/lesson/${lesson.id}`}>
              <span className="lesson-num">{index}.</span> {lesson.title}
              <span className="ds-sr-only"> — {t(`status.${lesson.status}`)}</span>
            </Link>
          </h3>
          {teacher && lesson.teacherReviewRecommended && (
            <p className="teacher-review-note" role="note">
              <Badge tone="warning">{t('courses.page.teacherReview')}</Badge> {t('courses.page.teacherReviewText')}
            </p>
          )}
          {lesson.learningObjectives?.length > 0 && (
            <details className="lesson-learn">
              <summary>{t('courses.page.learn')}</summary>
              <ul>{lesson.learningObjectives.map((o) => <li key={o}>{o}</li>)}</ul>
            </details>
          )}
          <p className="lesson-meta">
            <Badge>{t(`runtime.${lesson.runtime}`, { defaultValue: lesson.runtime })}</Badge>
            <span>{t('courses.task', { count: lesson.taskCount })}</span>
            {lesson.grade ? <span>{t('courses.page.grade', { grade: lesson.grade })}</span> : null}
          </p>
        </div>
        <div className="lesson-progress">
          <ProgressBar value={lesson.completedTasks} max={lesson.taskCount} label={t('courses.page.lessonTasks', { title: lesson.title, done: lesson.completedTasks, total: lesson.taskCount })} size="sm" />
          <span>{t('courses.page.lessonTasksShort', { done: lesson.completedTasks, total: lesson.taskCount })}</span>
        </div>
        <span className="lesson-cta" aria-hidden="true">{label} <ArrowRight size={16} className="ds-icon-flip" /></span>
      </Card>
    </li>
  )
}

function CourseSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="page" role="status" aria-busy="true" aria-label={t('courses.page.loadingCourse')}>
      <Skeleton width={240} height={16} />
      <Card padding="lg"><Skeleton width="40%" height={36} /><br /><Skeleton width="80%" height={18} /><br /><Skeleton width={180} height={52} radius="18px" /></Card>
      {[0, 1, 2].map((i) => <Card key={i} padding="md"><Skeleton height={44} /></Card>)}
    </div>
  )
}
