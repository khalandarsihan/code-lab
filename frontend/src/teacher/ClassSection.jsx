import { useTranslation } from 'react-i18next'
import { Award, Grid3x3, SearchX, Trophy, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useMemo } from 'react'
import { getClassOverview } from '../adapters/courseAdapter.js'
import { filterStudents, sortStudents } from '../courses/teacher.js'
import { timeAgo } from '../courses/format.js'
import { formatNumber } from '../i18n/format.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import ClassOptions from './ClassOptions.jsx'
import Avatar from '../ui/Avatar.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import ProgressBar from '../ui/ProgressBar.jsx'
import ProgressRing from '../ui/ProgressRing.jsx'
import Skeleton from '../ui/Skeleton.jsx'

/** One class: a card (title, grade, number of students, overall completion) and the table of its students. */
export default function ClassSection({ cls, query, sort, onOpenStudent }) {
  const { t } = useTranslation()
  const { status, data, error, reload } = useAsync(() => getClassOverview(cls.name), [cls.name])
  const rows = useMemo(() => (data ? sortStudents(filterStudents(data.students, query), sort) : []), [data, query, sort])
  const titleId = `class-${cls.name}`

  return (
    <section aria-labelledby={titleId} className="class-section">
      <Card className="class-card" padding="md">
        <div>
          <h2 id={titleId}>{cls.title}</h2>
          <p className="muted">
            {cls.grade ? `${t('teacherHome.gradeLine', { grade: cls.grade })} · ` : ''}{cls.academicYear ? `${cls.academicYear} · ` : ''}{t('teacherHome.studentCount', { count: cls.studentCount })}
          </p>
        </div>
        <div className="class-completion">
          <Link className="ds-btn ds-btn-secondary ds-btn-sm" to={`/teacher/class/${encodeURIComponent(cls.name)}`}><Users size={16} aria-hidden="true" /> {t('classPage.open')}</Link>
          <Link className="ds-btn ds-btn-secondary ds-btn-sm" to={`/teacher/class/${encodeURIComponent(cls.name)}/heatmap`}><Grid3x3 size={16} aria-hidden="true" /> {t('teacherHome.heatmap')}</Link>
          <Link className="ds-btn ds-btn-secondary ds-btn-sm" to={`/teacher/class/${encodeURIComponent(cls.name)}/challenges`}><Trophy size={16} aria-hidden="true" /> {t('teacherHome.challenges')}</Link>
          <Link className="ds-btn ds-btn-secondary ds-btn-sm" to={`/teacher/class/${encodeURIComponent(cls.name)}/certificates`}><Award size={16} aria-hidden="true" /> {t('certificates.class.tab')}</Link>
          <ProgressRing value={cls.completionPercent} size={64} label={t('teacherHome.classCompletion', { title: cls.title, percent: cls.completionPercent })} />
          <span className="muted">{t('teacherHome.overallCompletion')}</span>
        </div>
        <ClassOptions cls={cls} />
      </Card>

      {status === 'loading' && <Card padding="md"><div role="status" aria-label={t('teacherHome.loadingStudents')}><Skeleton height={40} /><br /><Skeleton height={40} /><br /><Skeleton height={40} /></div></Card>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && data.students.length === 0 && (
        <Card><EmptyState icon={<Users size={28} />} title={t('teacherHome.noStudentsTitle')}>{t('teacherHome.noStudents')}</EmptyState></Card>
      )}
      {status === 'ready' && data.students.length > 0 && rows.length === 0 && (
        <Card><EmptyState compact icon={<SearchX size={26} />} title={t('teacherHome.noMatch')} /></Card>
      )}
      {status === 'ready' && rows.length > 0 && (
        <Card padding="none" className="table-card">
          <div className="table-scroll">
            <table className="student-table">
              <caption className="ds-sr-only">{t('teacherHome.studentsOf', { title: cls.title })}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('teacherHome.student')}</th>
                  {data.courses.map((c) => <th scope="col" key={c.slug}>{c.title}</th>)}
                  <th scope="col">{t('teacherHome.overall')}</th>
                  <th scope="col">{t('teacherHome.lastActive')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.user}>
                    <th scope="row">
                      <button type="button" className="student-link" onClick={() => onOpenStudent(cls, data, s)}>
                        <Avatar name={s.fullName} src={s.image} size={32} />
                        <span>{s.fullName}</span>
                      </button>
                    </th>
                    {data.courses.map((c) => {
                      const p = s.courses[c.slug] ?? { percent: 0 }
                      return (
                        <td key={c.slug} data-accent={c.accentColor}>
                          <div className="cell-bar">
                            <ProgressBar value={p.percent} label={t('teacherHome.studentCourse', { student: s.fullName, course: c.title, percent: p.percent })} size="sm" />
                            <span>{p.percent}%</span>
                          </div>
                        </td>
                      )
                    })}
                    <td><strong>{s.completionPercent}%</strong></td>
                    <td className="muted">{s.lastActive ? timeAgo(s.lastActive, new Date(), t) : t('teacherHome.never')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </section>
  )
}
