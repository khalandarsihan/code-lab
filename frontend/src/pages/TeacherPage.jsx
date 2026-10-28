import { useTranslation } from 'react-i18next'
import { ExternalLink, GraduationCap, Search } from 'lucide-react'
import { useState } from 'react'
import { listClasses } from '../adapters/courseAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { deskLink } from '../auth/deskLink.js'
import { SORTS } from '../courses/teacher.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import ClassSection from '../teacher/ClassSection.jsx'
import StudentPanel from '../teacher/StudentPanel.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import './pages.css'
import '../teacher/teacher.css'

export default function TeacherPage() {
  const { t } = useTranslation()
  usePageTitle(t('teacherHome.title'))
  const { session } = useAuth()
  const desk = deskLink(session)
  const { status, data: classes, error, reload } = useAsync(listClasses)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('name')
  const [open, setOpen] = useState(null) // { cls, overview, student }
  const [only, setOnly] = useState('') // the class switcher: '' = every class

  return (
    <div className="page">
      <header className="teacher-head">
        <div>
          <h1>{t('teacherHome.hello', { name: session.fullName })}</h1>
          <p className="muted">{t('teacherHome.intro')}</p>
        </div>
        {desk && <a className="ds-link teacher-desk" href={desk}><ExternalLink size={16} aria-hidden="true" /> {t('teacherHome.openDesk')}</a>}
      </header>

      {status === 'loading' && <div role="status" aria-label={t('teacherHome.loadingClasses')} aria-busy="true"><Card padding="md"><Skeleton width="30%" height={26} /><br /><Skeleton height={120} /></Card></div>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && classes.length === 0 && (
        <Card>
          <EmptyState icon={<GraduationCap size={28} />} title={t('teacherHome.noClassesTitle')}>
            {t('teacherHome.noClasses')}
          </EmptyState>
        </Card>
      )}
      {status === 'ready' && classes.length > 0 && (
        <>
          <div className="teacher-tools">
            <div className="search-box">
              <Search size={18} aria-hidden="true" />
              <label htmlFor="student-search" className="ds-sr-only">{t('teacherHome.searchStudents')}</label>
              <input id="student-search" type="search" placeholder={t('teacherHome.searchStudents')} value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
            </div>
            {classes.length > 1 && (
              <label className="sort-box">
                <span>{t('classPage.switch')}</span>
                <select value={only} onChange={(e) => setOnly(e.target.value)} data-testid="home-class-switcher">
                  <option value="">{t('classPage.everyClass')}</option>
                  {classes.map((c) => <option key={c.name} value={c.name}>{c.title}</option>)}
                </select>
              </label>
            )}
            <label className="sort-box">
              <span>{t('teacherHome.sortBy')}</span>
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                {SORTS.map((s) => <option key={s.id} value={s.id}>{t(s.labelKey)}</option>)}
              </select>
            </label>
          </div>
          {classes.filter((c) => !only || c.name === only).map((cls) => (
            <ClassSection key={cls.name} cls={cls} query={query} sort={sort} onOpenStudent={(c, overview, student) => setOpen({ cls: c, overview, student })} />
          ))}
        </>
      )}

      {open && <StudentPanel cls={open.cls} student={open.student} courses={open.overview.courses} onClose={() => setOpen(null)} />}
    </div>
  )
}
