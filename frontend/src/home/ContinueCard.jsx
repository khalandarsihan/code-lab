import { ArrowRight, Rocket } from 'lucide-react'
import { Link } from 'react-router-dom'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import CourseIcon from '../ui/CourseIcon.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ProgressBar from '../ui/ProgressBar.jsx'

/** The big "Continue learning" card. With nothing to continue it invites the student to start a course. */
export default function ContinueCard({ item, firstCourse }) {
  if (!item) {
    return (
      <Card className="continue-card is-empty" padding="lg">
        <EmptyState
          icon={<Rocket size={28} />}
          title="Start your first course"
          action={firstCourse && <Button as={Link} to={`/course/${firstCourse.slug}`} variant="primary" size="lg" iconEnd={<ArrowRight size={18} className="ds-icon-flip" />}>Start {firstCourse.title}</Button>}
        >
          Pick a course below and solve your first task. It only takes a few minutes.
        </EmptyState>
      </Card>
    )
  }
  const next = item.reason === 'next_lesson'
  return (
    <Card className="continue-card" accent={item.accentColor} padding="lg">
      <p className="continue-kicker"><Badge tone="accent">{item.courseTitle}</Badge></p>
      <div className="continue-body">
        <CourseIcon name={item.icon} accent={item.accentColor} tile={64} size={30} />
        <div>
          <p className="continue-label">{next ? 'Up next' : 'Continue learning'}</p>
          <h2>{item.lessonTitle}</h2>
          <p className="muted">
            {next || !item.taskNumber ? `${item.taskCount} tasks` : `Task ${item.taskNumber} of ${item.taskCount}`}
            {!next && ` · ${item.completedTasks} done`}
          </p>
        </div>
      </div>
      <ProgressBar value={item.completedTasks} max={item.taskCount} label="Lesson progress" />
      <Button as={Link} to={`/course/${item.courseSlug}/lesson/${item.lessonId}`} variant="primary" size="lg" iconEnd={<ArrowRight size={18} className="ds-icon-flip" />}>
        {next ? 'Start next lesson' : 'Continue learning'}
      </Button>
    </Card>
  )
}
