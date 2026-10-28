import { Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getInstituteStudentAttempts, listInstituteStudents } from '../adapters/rosterAdapter.js'
import { timeAgo } from '../courses/format.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import StudentPanel from '../teacher/StudentPanel.jsx'
import Avatar from '../ui/Avatar.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import ProgressBar from '../ui/ProgressBar.jsx'
import Skeleton from '../ui/Skeleton.jsx'

/** Every active student of the institute, in a class or not, with progress; open one for attempts, submitted code and progress by course. */
export default function StudentsTab() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState('') // '' = everyone, 'none' = students in no class
  const [open, setOpen] = useState(null)
  const list = useAsync(() => listInstituteStudents(search.trim() || undefined), [search])
  const students = (list.data?.students ?? []).filter((s) => scope !== 'none' || s.classes.length === 0)

  return (
    <div className="inst-tab">
      <div className="inst-toolbar">
        <div className="inst-toolbar">
          <div className="search-box">
            <Search size={18} aria-hidden="true" />
            <label htmlFor="students-search" className="ds-sr-only">{t('instituteAdmin.students.search')}</label>
            <input id="students-search" type="search" placeholder={t('instituteAdmin.students.search')} value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
          </div>
          <label className="inst-field">
            <span>{t('instituteAdmin.students.show')}</span>
            <select className="inst-select" value={scope} onChange={(e) => setScope(e.target.value)} data-testid="students-scope">
              <option value="">{t('instituteAdmin.students.everyone')}</option>
              <option value="none">{t('instituteAdmin.students.noClass')}</option>
            </select>
          </label>
        </div>
      </div>
      {list.status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={120} /></Card>}
      {list.status === 'error' && <ErrorState message={errorText(list.error)} onRetry={list.reload} />}
      {list.status === 'ready' && students.length === 0 && <Card><EmptyState compact title={t('instituteAdmin.students.none')} /></Card>}
      {list.status === 'ready' && students.length > 0 && (
        <Card padding="none" className="table-card">
          <div className="table-scroll">
            <table className="student-table" data-testid="students-table">
              <caption className="ds-sr-only">{t('instituteAdmin.tabs.students')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('instituteAdmin.people.col.person')}</th>
                  <th scope="col">{t('instituteAdmin.people.col.username')}</th>
                  <th scope="col">{t('instituteAdmin.students.class')}</th>
                  <th scope="col">{t('instituteAdmin.courses.col')}</th>
                  <th scope="col">{t('instituteAdmin.students.progress')}</th>
                  <th scope="col">{t('instituteAdmin.students.lastActive')}</th>
                  <th scope="col"><span className="ds-sr-only">{t('institutes.col.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.user}>
                    <th scope="row"><span className="student-link"><Avatar name={s.fullName} src={s.image} size={32} /><span>{s.fullName}</span></span></th>
                    <td dir="ltr">{s.user}</td>
                    <td>
                      {s.classes.length ? s.classes.join(', ') : <Badge tone="warning">{t('instituteAdmin.students.noClassBadge')}</Badge>}
                      {s.isPractice && <Badge tone="warning">{t('instituteAdmin.classes.practice')}</Badge>}
                    </td>
                    <td>{s.assignedCourses.length ? t('instituteAdmin.courses.some', { count: s.assignedCourses.length }) : <span className="muted">{t('instituteAdmin.courses.all')}</span>}</td>
                    <td><ProgressBar value={s.completionPercent} label={`${s.fullName}: ${s.completionPercent}%`} size="sm" /></td>
                    <td>{s.lastActive ? timeAgo(s.lastActive, new Date(), t) : <span className="muted">{t('instituteAdmin.students.never')}</span>}</td>
                    <td className="inst-row-actions">
                      <Button size="sm" onClick={() => setOpen(s)} aria-label={t('instituteAdmin.students.detailsFor', { name: s.fullName })}>{t('instituteAdmin.students.details')}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {open && <StudentPanel student={open} courses={list.data.courses} loadAttempts={() => getInstituteStudentAttempts(open.user)} onClose={() => setOpen(null)} />}
    </div>
  )
}
