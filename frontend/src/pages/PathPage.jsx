import { useTranslation } from 'react-i18next'
import { Compass } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { listCourses } from '../adapters/courseAdapter.js'
import { levelsOf } from '../courses/paths.js'
import { levelName, pathDescription, pathTitle } from '../courses/pathText.js'
import CourseCard from '../home/CourseCard.jsx'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Breadcrumbs from '../layout/Breadcrumbs.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import './pages.css'

/** A learning path: its levels as course cards. Any level can be opened; the order is a recommendation. */
export default function PathPage() {
  const { t } = useTranslation()
  const { path } = useParams()
  const title = pathTitle(path, t)
  usePageTitle(title)
  const { status, data, error, reload } = useAsync(listCourses, [])
  const levels = status === 'ready' ? levelsOf(data, path) : []
  return (
    <div className="page">
      <Breadcrumbs items={[{ label: t('nav.home'), to: '/home' }, { label: t('courses.title'), to: '/courses' }, { label: title }]} />
      <header>
        <h1>{title}</h1>
        <p className="muted">{pathDescription(path, t)} {t('paths.advice')}</p>
      </header>
      {status === 'loading' && (
        <div className="course-grid" role="status" aria-busy="true" aria-label={t('courses.loading')}>
          {[0, 1, 2].map((i) => <Card key={i} padding="md"><Skeleton width={48} height={48} radius="12px" /><br /><Skeleton width="70%" height={22} /><br /><Skeleton height={40} /></Card>)}
        </div>
      )}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && levels.length === 0 && (
        <EmptyState icon={<Compass size={28} />} title={t('paths.notFoundTitle')} action={<Button as={Link} to="/courses" variant="primary">{t('courses.page.seeAll')}</Button>}>
          {t('courses.page.notFound')}
        </EmptyState>
      )}
      {levels.length > 0 && (
        <ol className="course-grid path-levels-grid" aria-label={t('paths.levels')}>
          {levels.map((c) => (
            <li key={c.slug} data-level={c.level}>
              <Badge tone="primary">{levelName(c.level, t)}</Badge>
              <CourseCard course={c} />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
