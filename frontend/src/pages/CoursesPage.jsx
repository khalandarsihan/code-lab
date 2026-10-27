import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth/AuthContext.jsx'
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
  const { t } = useTranslation()
  const { session } = useAuth()
  usePageTitle(t('courses.title'))
  const { status, data, error, reload } = useAsync(listCourses)
  return (
    <div className="page">
      <Breadcrumbs items={[{ label: t('nav.home'), to: '/home' }, { label: t('courses.title') }]} />
      <header>
        <h1>{t('courses.title')}</h1>
        <p className="muted">{t('courses.intro')}</p>
      </header>
      {status === 'loading' && (
        <div className="course-grid" role="status" aria-label={t('courses.loading')} aria-busy="true">
          {[0, 1, 2].map((i) => <Card key={i} padding="md"><Skeleton width={48} height={48} radius="12px" /><br /><Skeleton width="70%" height={22} /><br /><Skeleton height={40} /></Card>)}
        </div>
      )}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && (data.length ? <CourseCatalogue courses={data} user={session?.user} /> : <EmptyState icon={<BookOpen size={28} />} title={t('courses.emptyTitle')}>{t('courses.empty')}</EmptyState>)}
    </div>
  )
}
