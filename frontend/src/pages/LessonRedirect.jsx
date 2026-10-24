import { useTranslation } from 'react-i18next'
import { Navigate, useParams } from 'react-router-dom'
import { getLesson } from '../adapters/lessonAdapter.js'
import { useAsync } from '../hooks/useAsync.js'
import Spinner from '../ui/Spinner.jsx'
import NotFound from './NotFound.jsx'

const LAST_KEY = 'codelab.lastLesson'
const remembered = () => {
  try {
    return localStorage.getItem(LAST_KEY)
  } catch {
    return null
  }
}

/**
 * The old address /lesson/:id (still in bookmarks and the README) -> /course/:slug/lesson/:id.
 * Bare /lesson goes to the lesson the student used last, else to the course list.
 */
export default function LessonRedirect() {
  const { t } = useTranslation()
  const { lessonId } = useParams()
  const id = lessonId ?? remembered()
  const { status, data: lesson } = useAsync(() => (id ? getLesson(id) : Promise.resolve(null)), [id])
  if (!id) return <Navigate to="/courses" replace />
  if (status === 'loading') return <p role="status" className="auth-wait" style={{ padding: 32 }}><Spinner size={22} /> {t('lab.loading')}</p>
  if (status === 'error' || !lesson?.course) return lessonId ? <NotFound /> : <Navigate to="/courses" replace />
  return <Navigate to={`/course/${lesson.course}/lesson/${encodeURIComponent(lesson.id)}`} replace />
}
