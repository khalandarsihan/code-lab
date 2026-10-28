import { Search, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addClassStudents, getInstituteStudentAttempts, listInstituteStudents } from '../adapters/rosterAdapter.js'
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
import Alert from '../ui/Alert.jsx'
import Modal from '../ui/Modal.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import { useToast } from '../ui/Toast.jsx'
import StudentHeatmap from './StudentHeatmap.jsx'

/** Every active student of the institute, in a class or not, with progress; open one for attempts, submitted code and progress by course. */
export default function StudentsTab({ classes = [], onChanged = () => {} }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState('') // '' = everyone, 'none' = students in no class
  const [open, setOpen] = useState(null)
  const [picked, setPicked] = useState([]) // usernames ticked in the table
  const [enrolling, setEnrolling] = useState(false)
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
        <Button iconStart={<UserPlus size={18} aria-hidden="true" />} disabled={!picked.length} onClick={() => setEnrolling(true)} data-testid="add-to-class">{t('instituteAdmin.students.addToClass', { count: picked.length })}</Button>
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
                  <th scope="col">
                    <input type="checkbox" aria-label={t('instituteAdmin.access.selectAll')} checked={students.length > 0 && students.every((s) => picked.includes(s.user))}
                      onChange={(e) => setPicked(e.target.checked ? students.map((s) => s.user) : [])} data-testid="students-pick-all" />
                  </th>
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
                    <td>
                      <input type="checkbox" aria-label={t('instituteAdmin.courses.pick', { name: s.fullName })} checked={picked.includes(s.user)}
                        onChange={(e) => setPicked(e.target.checked ? [...picked, s.user] : picked.filter((u) => u !== s.user))} data-testid={`student-pick-${s.user}`} />
                    </td>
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
      {open && <StudentPanel student={open} courses={list.data.courses} loadAttempts={() => getInstituteStudentAttempts(open.user)} heatmapView={<StudentHeatmap student={open} />} onClose={() => setOpen(null)} />}
      {enrolling && <AddToClass usernames={picked} classes={classes.filter((c) => c.status !== 'Archived')} onClose={() => setEnrolling(false)} onDone={() => (setEnrolling(false), setPicked([]), list.reload(), onChanged())} />}
    </div>
  )
}

/** Put the ticked students on a class of this institute. Students already on it, or who cannot be added, are listed and left alone. */
function AddToClass({ usernames, classes, onClose, onDone }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [className, setClassName] = useState(classes[0]?.name ?? '')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')

  async function save() {
    setSaving(true)
    setProblem('')
    try {
      const out = await addClassStudents(className, usernames)
      toast.success(t('instituteAdmin.students.added', { count: out.added.length }))
      if (out.skipped.length) toast.info?.(t('instituteAdmin.students.skipped', { count: out.skipped.length }))
      onDone()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={t('instituteAdmin.students.addTitle', { count: usernames.length })} onClose={onClose} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} disabled={!className} onClick={save} data-testid="confirm-add-to-class">{t('instituteAdmin.students.addConfirm')}</Button></>}>
      {classes.length === 0 ? (
        <Alert tone="info">{t('instituteAdmin.students.noClasses')}</Alert>
      ) : (
        <>
          {problem && <Alert tone="error">{problem}</Alert>}
          <label className="inst-field">
            <span>{t('instituteAdmin.students.class')}</span>
            <select className="inst-select" value={className} onChange={(e) => setClassName(e.target.value)} data-testid="add-to-class-select">
              {classes.map((c) => <option key={c.name} value={c.name}>{c.title}</option>)}
            </select>
          </label>
        </>
      )}
    </Modal>
  )
}
