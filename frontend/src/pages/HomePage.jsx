import { gridProps } from '../home/gridLayout.js'
import { CheckCircle2, Flame, History } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { listCourses, getHome } from '../adapters/courseAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import MyCertificatesCard from '../certificates/MyCertificatesCard.jsx'
import { firstName } from '../courses/format.js'
import UpcomingTests from '../tests/UpcomingTests.jsx'
import ContinueCard from '../home/ContinueCard.jsx'
import CourseCard from '../home/CourseCard.jsx'
import CourseCatalogue from '../home/CourseCatalogue.jsx'
import RecentResults from '../home/RecentResults.jsx'
import StatTile from '../home/StatTile.jsx'
import RewardsSection from '../rewards/RewardsSection.jsx'
import WeeklyChart from '../home/WeeklyChart.jsx'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import './pages.css'

export default function HomePage() {
  const { t } = useTranslation()
  usePageTitle(t('home.title'))
  const { session } = useAuth()
  const { status, data, error, reload } = useAsync(async () => {
    const [home, courses] = await Promise.all([getHome(), listCourses()])
    return { home, courses }
  })

  return (
    <div className="page">
      <header>
        <h1>{t('home.welcome', { name: firstName(session.fullName, t('common.there')) })}</h1>
        <p className="muted">
          {status === 'ready' && data.home.streakDays > 0
            ? t('home.streak', { count: data.home.streakDays })
            : t('home.whatBuild')}
        </p>
      </header>
      {status === 'loading' && <HomeSkeleton />}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && <HomeContent home={data.home} courses={data.courses} user={session.user} />}
    </div>
  )
}

function HomeContent({ home, courses, user }) {
  const { t } = useTranslation()
  const myCourses = home.courseProgress
  const firstCourse = courses[0]
  return (
    <>
      <div className="home-top">
        <ContinueCard item={home.continueLearning} firstCourse={firstCourse} />
        <div className="home-stats">
          <StatTile tone="orange" icon={<Flame size={24} />} value={home.streakDays} label={t('home.dayStreak')} />
          <StatTile tone="green" icon={<CheckCircle2 size={24} />} value={home.totalCompletedTasks} label={t('home.tasksCompleted')} />
        </div>
      </div>

      <RewardsSection courseTitles={Object.fromEntries(courses.map((c) => [c.slug, c.title]))} />
      <MyCertificatesCard />

      <section aria-labelledby="my-courses">
        <div className="section-head"><h2 id="my-courses">{t('home.myCourses')}</h2></div>
        {myCourses.length ? (
          <div className="course-row balanced" {...gridProps(myCourses.length)}>
            {myCourses.map((c) => <CourseCard key={c.slug} course={c} variant="progress" />)}
          </div>
        ) : (
          <Card padding="md"><p className="muted my-courses-empty">{t('home.myCoursesEmpty')}</p></Card>
        )}
      </section>

      <div className="home-cols">
        <section aria-labelledby="recent">
          <div className="section-head"><h2 id="recent">{t('home.recent')}</h2></div>
          <Card padding="sm">
            {home.recentResults.length ? (
              <RecentResults results={home.recentResults} />
            ) : (
              <EmptyState compact icon={<History size={26} />} title={t('home.noResultsTitle')}>{t('home.noResults')}</EmptyState>
            )}
          </Card>
        </section>
        <div className="home-side">
          <section aria-labelledby="week">
            <div className="section-head"><h2 id="week">{t('home.thisWeek')}</h2></div>
            <Card padding="md"><WeeklyChart days={home.weeklyActivity} /></Card>
          </section>
          <section aria-labelledby="tests">
            <div className="section-head"><h2 id="tests">{t('tests.upcoming.title')}</h2></div>
            <Card padding="sm">
              <UpcomingTests tests={home.upcomingTests ?? []} />
            </Card>
          </section>
        </div>
      </div>

      <section aria-labelledby="browse">
        <div className="section-head"><h2 id="browse">{t('home.browse')}</h2></div>
        <CourseCatalogue courses={courses} user={user} />
      </section>
    </>
  )
}

function HomeSkeleton() {
  const { t } = useTranslation()
  return (
    <div aria-busy="true" aria-label={t('home.loadingHome')} role="status" className="home-skeleton">
      <div className="home-top">
        <Card padding="lg"><Skeleton width="30%" height={20} /><br /><Skeleton width="60%" height={32} /><br /><Skeleton height={10} /><br /><Skeleton width={200} height={52} radius="18px" /></Card>
        <div className="home-stats"><Card padding="md"><Skeleton height={48} /></Card><Card padding="md"><Skeleton height={48} /></Card></div>
      </div>
      <div className="course-row">{[0, 1, 2].map((i) => <Card key={i} padding="md"><Skeleton width={48} height={48} radius="12px" /><br /><Skeleton width="70%" height={22} /><br /><Skeleton height={10} /></Card>)}</div>
    </div>
  )
}
