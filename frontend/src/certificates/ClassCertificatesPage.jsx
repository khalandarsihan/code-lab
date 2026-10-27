import { ArrowLeft, Award } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { getClassCertificates } from '../adapters/certificateAdapter.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatNumber } from '../i18n/format.js'
import Badge from '../ui/Badge.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import { CLASS_STATUS_TONE } from './certificateStatus.js'
import '../pages/pages.css'
import '../teacher/teacher.css'
import './certificates.css'

/** /teacher/class/:classId/certificates - read only: each student's certificate status per course. Teachers approve nothing here. */
export default function ClassCertificatesPage() {
  const { classId } = useParams()
  const { t } = useTranslation()
  usePageTitle(t('certificates.class.title'))
  const { status, data, error, reload } = useAsync(() => getClassCertificates(classId), [classId])

  const table = useMemo(() => {
    if (!data) return { students: [], by: new Map() }
    const students = []
    const seen = new Set()
    const by = new Map()
    for (const r of data.rows) {
      if (!seen.has(r.student)) {
        seen.add(r.student)
        students.push({ student: r.student, fullName: r.fullName })
      }
      by.set(`${r.student}|${r.course}`, r)
    }
    return { students, by }
  }, [data])

  return (
    <div className="page">
      <Link to="/teacher" className="back-link"><ArrowLeft size={16} aria-hidden="true" className="ds-icon-flip" /> {t('certificates.class.back')}</Link>
      <header className="teacher-head">
        <div>
          <h1>{t('certificates.class.title')}</h1>
          <p className="muted">{t('certificates.class.intro')}</p>
        </div>
      </header>
      {status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={26} width="30%" /><br /><Skeleton height={140} /></Card>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && data.courses.length === 0 && (
        <Card><EmptyState icon={<Award size={28} />} title={t('certificates.class.noCoursesTitle')}>{t('certificates.class.noCourses')}</EmptyState></Card>
      )}
      {status === 'ready' && data.courses.length > 0 && (
        <Card padding="none" className="table-card">
          <div className="table-scroll">
            <table className="student-table cert-class-table">
              <caption className="ds-sr-only">{t('certificates.class.caption')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('teacherHome.student')}</th>
                  {data.courses.map((c) => <th scope="col" key={c.name}>{c.title}</th>)}
                </tr>
              </thead>
              <tbody>
                {table.students.map((s) => (
                  <tr key={s.student}>
                    <th scope="row">{s.fullName}</th>
                    {data.courses.map((c) => {
                      const r = table.by.get(`${s.student}|${c.name}`)
                      return (
                        <td key={c.name}>
                          {r ? (
                            <>
                              <Badge tone={CLASS_STATUS_TONE[r.status]}>{t(`certificates.class.status.${r.status}`)}</Badge>
                              {r.status === 'not_eligible' && r.missing.length > 0 && (
                                <div className="muted">{r.missing.map((m) => t(`certificates.missing.${m}`)).join(', ')} <bdi dir="ltr">({formatNumber(r.tasksPassed)} / {formatNumber(r.tasksTotal)})</bdi></div>
                              )}
                            </>
                          ) : '—'}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
