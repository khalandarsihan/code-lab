import { Archive, ArchiveRestore, Pencil, Plus, Users } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { archiveClass, saveClass } from '../adapters/rosterAdapter.js'
import { errorText } from '../hooks/useAsync.js'
import { formatNumber } from '../i18n/format.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import Modal from '../ui/Modal.jsx'
import TextField from '../ui/TextField.jsx'
import { useToast } from '../ui/Toast.jsx'
import { classPayload, validateClassForm } from './forms.js'

const blank = { title: '', grade: '', academicYear: '', teacher: '', teachers: '', isPractice: false }
const formFor = (c) => ({
  title: c.title, grade: c.grade ?? '', academicYear: c.academicYear ?? '', teacher: c.teachers[0]?.username || c.teachers[0]?.user || '',
  teachers: c.teachers.slice(1).map((x) => x.username || x.user).join(', '), isPractice: c.isPractice,
})

/** The institute's classes (archived ones marked): create, edit, archive and restore. The roster itself is on each class's page. */
export default function ClassesTab({ classes, reload }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [editing, setEditing] = useState(null) // { cls } | { creating: true }
  const [showArchived, setShowArchived] = useState(false)
  const shown = classes.filter((c) => showArchived || c.status === 'Active')

  async function archive(c) {
    try {
      await archiveClass(c.name, c.status === 'Active')
      toast.success(t(c.status === 'Active' ? 'instituteAdmin.classes.archived' : 'instituteAdmin.classes.restored', { title: c.title }))
      reload()
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  return (
    <div className="inst-tab">
      <div className="inst-toolbar">
        <label className="inst-check">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          <span>{t('instituteAdmin.classes.showArchived')}</span>
        </label>
        <Button variant="primary" iconStart={<Plus size={18} aria-hidden="true" />} onClick={() => setEditing({ creating: true })}>{t('instituteAdmin.classes.new')}</Button>
      </div>
      {shown.length === 0 ? (
        <Card><EmptyState icon={<Users size={28} />} title={t('instituteAdmin.classes.none')}>{t('instituteAdmin.classes.noneHint')}</EmptyState></Card>
      ) : (
        <Card padding="none" className="table-card">
          <div className="table-scroll">
            <table className="student-table" data-testid="classes-table">
              <caption className="ds-sr-only">{t('instituteAdmin.tabs.classes')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('instituteAdmin.classes.col.class')}</th>
                  <th scope="col">{t('instituteAdmin.classes.col.teachers')}</th>
                  <th scope="col">{t('instituteAdmin.classes.col.students')}</th>
                  <th scope="col">{t('instituteAdmin.classes.col.status')}</th>
                  <th scope="col"><span className="ds-sr-only">{t('institutes.col.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.name}>
                    <th scope="row">
                      <Link to={`/teacher/class/${encodeURIComponent(c.name)}`}>{c.title}</Link>
                      <span className="muted inst-code">{[c.grade ? t('teacherHome.gradeLine', { grade: c.grade }) : '', c.academicYear].filter(Boolean).join(' · ')}</span>
                    </th>
                    <td>{c.teachers.map((x) => x.fullName).join(', ')}</td>
                    <td>{formatNumber(c.studentCount)}</td>
                    <td>
                      <Badge tone={c.status === 'Active' ? 'success' : 'neutral'}>{t(`instituteAdmin.classes.status.${c.status}`)}</Badge>
                      {c.isPractice && <Badge tone="warning">{t('instituteAdmin.classes.practice')}</Badge>}
                    </td>
                    <td className="inst-row-actions">
                      <Button size="sm" as={Link} to={`/teacher/class/${encodeURIComponent(c.name)}`} iconStart={<Users size={16} aria-hidden="true" />}>{t('instituteAdmin.classes.roster')}</Button>
                      <Button size="sm" iconStart={<Pencil size={16} aria-hidden="true" />} onClick={() => setEditing({ cls: c })} aria-label={t('instituteAdmin.classes.editFor', { title: c.title })}>{t('institutes.editShort')}</Button>
                      <Button size="sm" iconStart={c.status === 'Active' ? <Archive size={16} aria-hidden="true" /> : <ArchiveRestore size={16} aria-hidden="true" />} onClick={() => archive(c)} aria-label={t(c.status === 'Active' ? 'instituteAdmin.classes.archiveFor' : 'instituteAdmin.classes.restoreFor', { title: c.title })}>
                        {t(c.status === 'Active' ? 'instituteAdmin.classes.archive' : 'instituteAdmin.classes.restore')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {editing && <ClassModal {...editing} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), reload())} />}
    </div>
  )
}

function ClassModal({ cls, creating = false, onClose, onSaved }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [form, setForm] = useState(creating ? blank : formFor(cls))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const err = (k) => (errors[k] ? t(errors[k]) : undefined)

  async function save() {
    const found = validateClassForm(form)
    setErrors(found)
    if (Object.keys(found).length) return
    setSaving(true)
    setProblem('')
    try {
      await saveClass(classPayload(form, creating ? undefined : cls.name))
      toast.success(t(creating ? 'instituteAdmin.classes.created' : 'instituteAdmin.classes.saved'))
      onSaved()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={t(creating ? 'instituteAdmin.classes.new' : 'instituteAdmin.classes.editTitle')} onClose={onClose} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} onClick={save}>{t('common.save')}</Button></>}>
      {problem && <Alert tone="error">{problem}</Alert>}
      <div className="inst-form">
        <TextField label={t('instituteAdmin.classes.form.title')} value={form.title} onChange={set('title')} error={err('title')} required />
        <div className="inst-row">
          <TextField label={t('instituteAdmin.classes.form.grade')} type="number" min="0" max="12" value={form.grade} onChange={set('grade')} error={err('grade')} />
          <TextField label={t('instituteAdmin.classes.form.year')} hint="2026-27" value={form.academicYear} onChange={set('academicYear')} />
        </div>
        <TextField label={t('instituteAdmin.classes.form.teacher')} hint={t('instituteAdmin.classes.form.userHint')} value={form.teacher} onChange={set('teacher')} error={err('teacher')} required autoComplete="off" />
        <TextField label={t('instituteAdmin.classes.form.coTeachers')} hint={t('instituteAdmin.classes.form.coTeachersHint')} value={form.teachers} onChange={set('teachers')} autoComplete="off" />
        <label className="inst-check">
          <input type="checkbox" checked={form.isPractice} onChange={set('isPractice')} />
          <span>{t('instituteAdmin.classes.form.practice')}</span>
        </label>
        <p className="muted">{t('instituteAdmin.classes.form.practiceHint')}</p>
      </div>
    </Modal>
  )
}
