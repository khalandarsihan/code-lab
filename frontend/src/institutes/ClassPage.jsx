import { Award, ClipboardList, Grid3x3, MoveRight, Plus, UserMinus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { listClasses } from '../adapters/courseAdapter.js'
import { addClassStudents, getClassPage, getRosterCandidates, moveClassStudent, removeClassStudent } from '../adapters/rosterAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { timeAgo } from '../courses/format.js'
import { filterStudents, sortStudents } from '../courses/teacher.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatNumber } from '../i18n/format.js'
import Alert from '../ui/Alert.jsx'
import Avatar from '../ui/Avatar.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Modal from '../ui/Modal.jsx'
import ProgressBar from '../ui/ProgressBar.jsx'
import ProgressRing from '../ui/ProgressRing.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import { useToast } from '../ui/Toast.jsx'
import { SKIP_REASONS, splitPeople } from './forms.js'
import '../pages/pages.css'
import '../teacher/teacher.css'
import './institutes.css'

const TEST_TONE = { Draft: 'neutral', Scheduled: 'primary', Open: 'success', Closed: 'warning' }

/** /teacher/class/:classId - one class: a class switcher, the roster with progress, the tests set for it, and (when allowed) roster editing. */
export default function ClassPage() {
  const { t } = useTranslation()
  const { classId } = useParams()
  const navigate = useNavigate()
  const { session } = useAuth()
  const toast = useToast()
  const page = useAsync(() => getClassPage(classId), [classId])
  const classes = useAsync(listClasses)
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [moving, setMoving] = useState(null)
  const [removing, setRemoving] = useState(null)
  const cls = page.data?.class
  usePageTitle(cls ? cls.title : t('classPage.title'))
  const rows = useMemo(() => (page.data ? sortStudents(filterStudents(page.data.students, query), 'name') : []), [page.data, query])
  const isAdmin = session.role === 'admin'

  async function remove(student) {
    try {
      await removeClassStudent(classId, student.user)
      toast.success(t('classPage.removed', { name: student.fullName }))
    } catch (e) {
      toast.error(errorText(e))
    }
    setRemoving(null)
    page.reload()
  }

  return (
    <div className="page">
      <header className="teacher-head">
        <div>
          <p className="muted"><Link to="/teacher">{t('classPage.allClasses')}</Link></p>
          <h1>{cls ? cls.title : t('classPage.title')}</h1>
          {cls && (
            <p className="muted">
              {[cls.grade ? t('teacherHome.gradeLine', { grade: cls.grade }) : '', cls.academicYear, t('teacherHome.studentCount', { count: cls.studentCount })].filter(Boolean).join(' · ')}
              {cls.status === 'Archived' && <Badge tone="neutral">{t('instituteAdmin.classes.status.Archived')}</Badge>}
              {cls.isPractice && <Badge tone="warning">{t('instituteAdmin.classes.practice')}</Badge>}
            </p>
          )}
        </div>
        {classes.status === 'ready' && classes.data.length > 1 && (
          <label className="inst-switch-class">
            <span>{t('classPage.switch')}</span>
            <select className="inst-select" data-testid="class-switcher" value={classId} onChange={(e) => navigate(`/teacher/class/${encodeURIComponent(e.target.value)}`)}>
              {classes.data.map((c) => <option key={c.name} value={c.name}>{c.title}</option>)}
            </select>
          </label>
        )}
      </header>

      {page.status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={26} width="30%" /><br /><Skeleton height={160} /></Card>}
      {page.status === 'error' && <ErrorState message={errorText(page.error)} onRetry={page.reload} />}
      {page.status === 'ready' && (
        <>
          <Card padding="md" className="class-card">
            <div>
              <h2>{t('classPage.teachers')}</h2>
              <p className="muted">{cls.teachers.map((x) => x.fullName).join(', ')}</p>
            </div>
            <div className="class-completion">
              <Link className="ds-btn ds-btn-secondary ds-btn-sm" to={`/teacher/class/${encodeURIComponent(classId)}/heatmap`}><Grid3x3 size={16} aria-hidden="true" /> {t('teacherHome.heatmap')}</Link>
              <Link className="ds-btn ds-btn-secondary ds-btn-sm" to={`/teacher/class/${encodeURIComponent(classId)}/certificates`}><Award size={16} aria-hidden="true" /> {t('certificates.class.tab')}</Link>
              <ProgressRing value={page.data.students.length ? Math.round(page.data.students.reduce((a, s) => a + s.completionPercent, 0) / page.data.students.length) : 0} size={64} label={t('teacherHome.overallCompletion')} />
            </div>
          </Card>

          <section aria-labelledby="roster-title" className="class-section">
            <div className="inst-toolbar">
              <h2 id="roster-title">{t('classPage.roster')}</h2>
              <div className="inst-actions">
                <label className="ds-sr-only" htmlFor="roster-search">{t('teacherHome.searchStudents')}</label>
                <input id="roster-search" className="inst-select" type="search" placeholder={t('teacherHome.searchStudents')} value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
                {page.data.canEditRoster && <Button variant="primary" iconStart={<Plus size={18} aria-hidden="true" />} onClick={() => setAdding(true)}>{t('classPage.addStudents')}</Button>}
              </div>
            </div>
            {!page.data.canEditRoster && <p className="muted">{t('classPage.rosterLocked')}</p>}
            {page.data.students.length === 0 ? (
              <Card><EmptyState compact title={t('teacherHome.noStudentsTitle')}>{t('teacherHome.noStudents')}</EmptyState></Card>
            ) : (
              <Card padding="none" className="table-card">
                <div className="table-scroll">
                  <table className="student-table" data-testid="roster-table">
                    <caption className="ds-sr-only">{t('teacherHome.studentsOf', { title: cls.title })}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t('teacherHome.student')}</th>
                        <th scope="col">{t('instituteAdmin.people.col.username')}</th>
                        <th scope="col">{t('teacherHome.overall')}</th>
                        <th scope="col">{t('teacherHome.lastActive')}</th>
                        {page.data.canEditRoster && <th scope="col"><span className="ds-sr-only">{t('institutes.col.actions')}</span></th>}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((s) => (
                        <tr key={s.user} data-testid={`roster-row-${s.username || s.user}`}>
                          <th scope="row"><span className="student-link"><Avatar name={s.fullName} src={s.image} size={32} /><span>{s.fullName}</span></span></th>
                          <td dir="ltr">{s.username || s.user}</td>
                          <td>
                            <div className="cell-bar">
                              <ProgressBar value={s.completionPercent} label={t('teacherHome.studentCourse', { student: s.fullName, course: t('teacherHome.overall'), percent: s.completionPercent })} size="sm" />
                              <span>{formatNumber(s.completionPercent)}%</span>
                            </div>
                          </td>
                          <td className="muted">{s.lastActive ? timeAgo(s.lastActive, new Date(), t) : t('teacherHome.never')}</td>
                          {page.data.canEditRoster && (
                            <td className="inst-row-actions">
                              {isAdmin && <Button size="sm" iconStart={<MoveRight size={16} aria-hidden="true" />} onClick={() => setMoving(s)} aria-label={t('classPage.moveFor', { name: s.fullName })}>{t('classPage.move')}</Button>}
                              <Button size="sm" iconStart={<UserMinus size={16} aria-hidden="true" />} onClick={() => setRemoving(s)} aria-label={t('classPage.removeFor', { name: s.fullName })}>{t('classPage.remove')}</Button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </section>

          <section aria-labelledby="tests-title" className="class-section">
            <div className="inst-toolbar">
              <h2 id="tests-title">{t('classPage.tests')}</h2>
              <Link className="ds-btn ds-btn-secondary ds-btn-sm" to="/teacher/tests"><ClipboardList size={16} aria-hidden="true" /> {t('nav.tests')}</Link>
            </div>
            {page.data.tests.length === 0 ? (
              <Card><EmptyState compact title={t('classPage.noTests')} /></Card>
            ) : (
              <Card padding="md">
                <ul className="inst-list" data-testid="class-tests">
                  {page.data.tests.map((x) => (
                    <li key={x.id}>
                      <span><strong>{x.title}</strong> <span className="muted" dir="ltr">{x.startDatetime.slice(0, 16)}</span></span>
                      <Badge tone={TEST_TONE[x.status] ?? 'neutral'}>{x.status}</Badge>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </section>
        </>
      )}

      {adding && <AddStudents className={classId} onClose={() => setAdding(false)} onDone={() => (setAdding(false), page.reload())} />}
      {moving && <MoveStudent student={moving} fromClass={classId} classes={classes.data ?? []} onClose={() => setMoving(null)} onDone={() => (setMoving(null), page.reload())} />}
      {removing && (
        <Modal title={t('classPage.removeTitle')} onClose={() => setRemoving(null)} footer={<><Button onClick={() => setRemoving(null)}>{t('common.cancel')}</Button><Button variant="danger" onClick={() => remove(removing)}>{t('classPage.removeConfirm')}</Button></>}>
          <p>{t('classPage.removeText', { name: removing.fullName, title: cls.title })}</p>
        </Modal>
      )}
    </div>
  )
}

function AddStudents({ className, onClose, onDone }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState([])
  const [typed, setTyped] = useState('')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const [skipped, setSkipped] = useState([])
  const candidates = useAsync(() => getRosterCandidates(className, search.trim() || undefined), [search])
  const toggle = (u) => setPicked((p) => (p.includes(u) ? p.filter((x) => x !== u) : [...p, u]))

  async function add() {
    const users = [...new Set([...picked, ...splitPeople(typed)])]
    if (!users.length) return setProblem(t('classPage.chooseSome'))
    setSaving(true)
    setProblem('')
    try {
      const out = await addClassStudents(className, users)
      if (out.added.length) toast.success(t('classPage.added', { count: out.added.length }))
      if (out.skipped.length) {
        setSkipped(out.skipped)
        setPicked([])
        setTyped('')
        candidates.reload()
        if (!out.added.length) return
      } else return onDone()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={t('classPage.addStudents')} onClose={skipped.length ? onDone : onClose} footer={<><Button onClick={skipped.length ? onDone : onClose}>{t(skipped.length ? 'common.close' : 'common.cancel')}</Button><Button variant="primary" loading={saving} onClick={add}>{t('classPage.addSelected')}</Button></>}>
      {problem && <Alert tone="error">{problem}</Alert>}
      {skipped.length > 0 && (
        <Alert tone="info">
          <p>{t('classPage.skipped')}</p>
          <ul>{skipped.map((s) => <li key={s.user}><span dir="ltr">{s.user}</span>: {t(SKIP_REASONS[s.reason] ?? 'institutes.skip.unknown')}</li>)}</ul>
        </Alert>
      )}
      <label className="inst-field">
        <span>{t('classPage.findStudents')}</span>
        <input className="inst-select" type="search" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
      </label>
      {candidates.status === 'ready' && candidates.data.length === 0 && <p className="muted">{t('classPage.noCandidates')}</p>}
      {candidates.status === 'ready' && candidates.data.length > 0 && (
        <ul className="inst-list" aria-label={t('classPage.candidates')} data-testid="candidates">
          {candidates.data.map((c) => (
            <li key={c.user}>
              <label className="inst-check">
                <input type="checkbox" checked={picked.includes(c.user)} onChange={() => toggle(c.user)} />
                <span>{c.fullName} <span className="muted" dir="ltr">{c.username || c.user}</span></span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <label className="inst-field">
        <span>{t('classPage.orType')}</span>
        <textarea className="inst-select" rows={3} value={typed} onChange={(e) => setTyped(e.target.value)} dir="ltr" />
      </label>
    </Modal>
  )
}

function MoveStudent({ student, fromClass, classes, onClose, onDone }) {
  const { t } = useTranslation()
  const toast = useToast()
  const options = classes.filter((c) => c.name !== fromClass)
  const [to, setTo] = useState(options[0]?.name ?? '')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')

  async function move() {
    setSaving(true)
    setProblem('')
    try {
      await moveClassStudent(student.user, fromClass, to)
      toast.success(t('classPage.moved', { name: student.fullName }))
      onDone()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={t('classPage.moveTitle', { name: student.fullName })} onClose={onClose} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} disabled={!to} onClick={move}>{t('classPage.move')}</Button></>}>
      {problem && <Alert tone="error">{problem}</Alert>}
      {options.length === 0 ? <p>{t('classPage.noOtherClass')}</p> : (
        <label className="inst-field">
          <span>{t('classPage.moveTo')}</span>
          <select className="inst-select" data-testid="move-target" value={to} onChange={(e) => setTo(e.target.value)}>
            {options.map((c) => <option key={c.name} value={c.name}>{c.title}</option>)}
          </select>
        </label>
      )}
    </Modal>
  )
}
