import { CalendarClock, CheckCircle2, Flame, History } from 'lucide-react'
import { listCourses, getHome } from '../adapters/courseAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { firstName, plural } from '../courses/format.js'
import ContinueCard from '../home/ContinueCard.jsx'
import CourseCard from '../home/CourseCard.jsx'
import CourseCatalogue from '../home/CourseCatalogue.jsx'
import RecentResults from '../home/RecentResults.jsx'
import StatTile from '../home/StatTile.jsx'
import WeeklyChart from '../home/WeeklyChart.jsx'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import './pages.css'

export default function HomePage() {
  usePageTitle('Home')
  const { session } = useAuth()
  const { status, data, error, reload } = useAsync(async () => {
    const [home, courses] = await Promise.all([getHome(), listCourses()])
    return { home, courses }
  })

  return (
    <div className="page">
      <header>
        <h1>Welcome back, {firstName(session.fullName)}!</h1>
        <p className="muted">
          {status === 'ready' && data.home.streakDays > 0
            ? `You are on a ${plural(data.home.streakDays, 'day')} streak. Keep it going!`
            : 'What will you build today?'}
        </p>
      </header>
      {status === 'loading' && <HomeSkeleton />}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && <HomeContent home={data.home} courses={data.courses} />}
    </div>
  )
}

function HomeContent({ home, courses }) {
  const myCourses = home.courseProgress
  const firstCourse = courses[0]
  return (
    <>
      <div className="home-top">
        <ContinueCard item={home.continueLearning} firstCourse={firstCourse} />
        <div className="home-stats">
          <StatTile tone="orange" icon={<Flame size={24} />} value={home.streakDays} label={home.streakDays === 1 ? 'day streak' : 'day streak'} />
          <StatTile tone="green" icon={<CheckCircle2 size={24} />} value={home.totalCompletedTasks} label="tasks completed" />
        </div>
      </div>

      <section aria-labelledby="my-courses">
        <div className="section-head"><h2 id="my-courses">My courses</h2></div>
        {myCourses.length ? (
          <div className="course-row">
            {myCourses.map((c) => <CourseCard key={c.slug} course={c} variant="progress" />)}
          </div>
        ) : (
          <Card padding="md"><p className="muted my-courses-empty">The courses you start will show up here, with your progress.</p></Card>
        )}
      </section>

      <div className="home-cols">
        <section aria-labelledby="recent">
          <div className="section-head"><h2 id="recent">Recent results</h2></div>
          <Card padding="sm">
            {home.recentResults.length ? (
              <RecentResults results={home.recentResults} />
            ) : (
              <EmptyState compact icon={<History size={26} />} title="No results yet">Solve a task and press Check. Your results will appear here.</EmptyState>
            )}
          </Card>
        </section>
        <div className="home-side">
          <section aria-labelledby="week">
            <div className="section-head"><h2 id="week">This week</h2></div>
            <Card padding="md"><WeeklyChart days={home.weeklyActivity} /></Card>
          </section>
          <section aria-labelledby="tests">
            <div className="section-head"><h2 id="tests">Upcoming tests</h2></div>
            <Card padding="sm">
              {/* The list stays empty until tests are scheduled by teachers (a later release). */}
              <EmptyState compact icon={<CalendarClock size={26} />} title="No tests scheduled">When your teacher sets a test, it will show up here.</EmptyState>
            </Card>
          </section>
        </div>
      </div>

      <section aria-labelledby="browse">
        <div className="section-head"><h2 id="browse">Browse all courses</h2></div>
        <CourseCatalogue courses={courses} />
      </section>
    </>
  )
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your home page" role="status" className="home-skeleton">
      <div className="home-top">
        <Card padding="lg"><Skeleton width="30%" height={20} /><br /><Skeleton width="60%" height={32} /><br /><Skeleton height={10} /><br /><Skeleton width={200} height={52} radius="18px" /></Card>
        <div className="home-stats"><Card padding="md"><Skeleton height={48} /></Card><Card padding="md"><Skeleton height={48} /></Card></div>
      </div>
      <div className="course-row">{[0, 1, 2].map((i) => <Card key={i} padding="md"><Skeleton width={48} height={48} radius="12px" /><br /><Skeleton width="70%" height={22} /><br /><Skeleton height={10} /></Card>)}</div>
    </div>
  )
}
