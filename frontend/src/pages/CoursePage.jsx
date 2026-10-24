import { ArrowRight, BookOpen, CheckCircle2, Circle, Clock, Compass, ListChecks, PlayCircle } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { getCourse } from '../adapters/courseAdapter.js'
import { formatHours, plural } from '../courses/format.js'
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

const RUNTIME = { python: 'Python', web: 'HTML & CSS', sql: 'SQL' }
const STATUS_TEXT = { completed: 'Completed', in_progress: 'In progress', not_started: 'Not started' }

export default function CoursePage() {
  const { slug } = useParams()
  const { status, data: course, error, reload } = useAsync(() => getCourse(slug), [slug])
  usePageTitle(course?.title ?? 'Course')

  if (status === 'loading') return <CourseSkeleton />
  if (status === 'error') return <div className="page"><ErrorState message={errorText(error)} onRetry={reload} /></div>
  if (!course) {
    return (
      <div className="page">
        <EmptyState icon={<Compass size={28} />} title="We can't find that course" action={<Button as={Link} to="/courses" variant="primary">See all courses</Button>}>
          It may have been renamed or is not published yet.
        </EmptyState>
      </div>
    )
  }

  const next = course.lessons.find((l) => l.id === course.nextLessonId)
  const startLabel = course.status === 'completed' ? 'Review the course' : course.started ? 'Continue' : 'Start the course'
  return (
    <div className="page" data-accent={course.accentColor}>
      <Breadcrumbs items={[{ label: 'Home', to: '/home' }, { label: 'Courses', to: '/courses' }, { label: course.title }]} />

      <header className="course-hero">
        <CourseIcon name={course.icon} accent={course.accentColor} tile={72} size={36} />
        <div className="course-hero-text">
          <h1>{course.title}</h1>
          <p>{course.description}</p>
          <div className="course-hero-badges">
            {course.gradeBand && <Badge>{course.gradeBand}</Badge>}
            <Badge tone="accent">{course.category}</Badge>
            <Badge icon={<BookOpen size={12} aria-hidden="true" />}>{plural(course.lessonCount, 'lesson')}</Badge>
            <Badge icon={<ListChecks size={12} aria-hidden="true" />}>{plural(course.taskCount, 'task')}</Badge>
            {course.estimatedHours > 0 && <Badge icon={<Clock size={12} aria-hidden="true" />}>About {formatHours(course.estimatedHours)}</Badge>}
          </div>
          {next && (
            <Button as={Link} to={`/course/${course.slug}/lesson/${next.id}`} variant="primary" size="lg" iconEnd={<ArrowRight size={18} className="ds-icon-flip" />}>
              {startLabel}
            </Button>
          )}
        </div>
        <div className="course-hero-progress">
          <ProgressRing value={course.percent} size={96} stroke={9} label={`${course.title}: ${course.percent}% complete`} />
          <p><strong>{course.completedTasks}</strong> of {course.taskCount} tasks done</p>
        </div>
      </header>

      <section aria-labelledby="lessons">
        <div className="section-head"><h2 id="lessons">Lessons</h2></div>
        {course.lessons.length === 0 ? (
          <Card><EmptyState icon={<BookOpen size={28} />} title="No lessons yet">Lessons will appear here when they are added.</EmptyState></Card>
        ) : (
          <ol className="lesson-list">
            {course.lessons.map((l, i) => <LessonRow key={l.id} lesson={l} index={i + 1} course={course} />)}
          </ol>
        )}
      </section>
    </div>
  )
}

function LessonRow({ lesson, index, course }) {
  const done = lesson.status === 'completed'
  const started = lesson.status === 'in_progress'
  const label = done ? 'Review' : started ? 'Continue' : 'Start'
  const Icon = done ? CheckCircle2 : started ? PlayCircle : Circle
  return (
    <li>
      <Card interactive padding="md" className="lesson-row">
        <Icon size={28} className={`lesson-status is-${lesson.status}`} aria-hidden="true" />
        <div className="lesson-info">
          <h3>
            <Link className="stretched" to={`/course/${course.slug}/lesson/${lesson.id}`}>
              <span className="lesson-num">{index}.</span> {lesson.title}
              <span className="ds-sr-only"> — {STATUS_TEXT[lesson.status]}</span>
            </Link>
          </h3>
          <p className="lesson-meta">
            <Badge>{RUNTIME[lesson.runtime] ?? lesson.runtime}</Badge>
            <span>{plural(lesson.taskCount, 'task')}</span>
            {lesson.grade ? <span>Grade {lesson.grade}</span> : null}
          </p>
        </div>
        <div className="lesson-progress">
          <ProgressBar value={lesson.completedTasks} max={lesson.taskCount} label={`${lesson.title}: ${lesson.completedTasks} of ${lesson.taskCount} tasks`} size="sm" />
          <span>{lesson.completedTasks}/{lesson.taskCount} tasks</span>
        </div>
        <span className="lesson-cta" aria-hidden="true">{label} <ArrowRight size={16} className="ds-icon-flip" /></span>
      </Card>
    </li>
  )
}

function CourseSkeleton() {
  return (
    <div className="page" role="status" aria-busy="true" aria-label="Loading the course">
      <Skeleton width={240} height={16} />
      <Card padding="lg"><Skeleton width="40%" height={36} /><br /><Skeleton width="80%" height={18} /><br /><Skeleton width={180} height={52} radius="18px" /></Card>
      {[0, 1, 2].map((i) => <Card key={i} padding="md"><Skeleton height={44} /></Card>)}
    </div>
  )
}
