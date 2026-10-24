import { listCourses } from '../adapters/courseAdapter.js'
import CourseCatalogue from '../home/CourseCatalogue.jsx'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Breadcrumbs from '../layout/Breadcrumbs.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import { BookOpen } from 'lucide-react'
import './pages.css'

export default function CoursesPage() {
  usePageTitle('Courses')
  const { status, data, error, reload } = useAsync(listCourses)
  return (
    <div className="page">
      <Breadcrumbs items={[{ label: 'Home', to: '/home' }, { label: 'Courses' }]} />
      <header>
        <h1>Courses</h1>
        <p className="muted">Pick a course and work through it one lesson at a time.</p>
      </header>
      {status === 'loading' && (
        <div className="course-grid" role="status" aria-label="Loading courses" aria-busy="true">
          {[0, 1, 2].map((i) => <Card key={i} padding="md"><Skeleton width={48} height={48} radius="12px" /><br /><Skeleton width="70%" height={22} /><br /><Skeleton height={40} /></Card>)}
        </div>
      )}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && (data.length ? <CourseCatalogue courses={data} /> : <EmptyState icon={<BookOpen size={28} />} title="No courses yet">Your teacher or administrator has not published any courses.</EmptyState>)}
    </div>
  )
}
