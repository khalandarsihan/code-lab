import { Building2, ExternalLink, KeyRound, Pause, Pencil, Play, Plus, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { addInstituteAdmin, getInstitute, listInstitutes, saveInstitute, setInstituteStatus } from '../adapters/rosterAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { deskLink } from '../auth/deskLink.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatNumber } from '../i18n/format.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Modal from '../ui/Modal.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import TextField from '../ui/TextField.jsx'
import { useToast } from '../ui/Toast.jsx'
import { emptyInstituteForm, formFromInstitute, payloadFromForm, validateInstituteForm } from './forms.js'
import InstituteForm from './InstituteForm.jsx'
import ProviderCard from './ProviderCard.jsx'
import '../pages/pages.css'
import '../teacher/teacher.css'
import './institutes.css'

/** /admin/institutes - the platform admin: every institute, its usage, create, edit, suspend, add the first administrator, open one to manage it. */
export default function InstitutesPage() {
  const { t } = useTranslation()
  usePageTitle(t('institutes.title'))
  const { session, switchInstitute } = useAuth()
  const desk = deskLink(session)
  const toast = useToast()
  const list = useAsync(listInstitutes)
  const [editing, setEditing] = useState(null) // { institute } | { creating: true }
  const [adminFor, setAdminFor] = useState(null)
  const [busy, setBusy] = useState('')

  async function toggle(i) {
    setBusy(i.name)
    try {
      await setInstituteStatus(i.name, i.status === 'Active' ? 'Suspended' : 'Active')
      toast.success(t(i.status === 'Active' ? 'institutes.suspended' : 'institutes.activated', { title: i.title }))
      list.reload()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="page">
      <header className="teacher-head">
        <div>
          <h1>{t('institutes.title')}</h1>
          <p className="muted">{t('institutes.intro')}</p>
        </div>
        <div className="inst-actions">
          {desk && <a className="ds-link teacher-desk" href={desk}><ExternalLink size={16} aria-hidden="true" /> {t('institutes.openDesk')}</a>}
          <Button variant="primary" iconStart={<Plus size={18} aria-hidden="true" />} onClick={() => setEditing({ creating: true })}>{t('institutes.new')}</Button>
        </div>
      </header>

      {list.status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={26} width="30%" /><br /><Skeleton height={160} /></Card>}
      {list.status === 'error' && <ErrorState message={errorText(list.error)} onRetry={list.reload} />}
      {list.status === 'ready' && list.data.length === 0 && <Card><EmptyState icon={<Building2 size={28} />} title={t('institutes.none')}>{t('institutes.noneHint')}</EmptyState></Card>}
      {list.status === 'ready' && list.data.length > 0 && (
        <Card padding="none" className="table-card">
          <div className="table-scroll">
            <table className="student-table inst-table" data-testid="institutes-table">
              <caption className="ds-sr-only">{t('institutes.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('institutes.col.name')}</th>
                  <th scope="col">{t('institutes.col.status')}</th>
                  <th scope="col">{t('institutes.col.students')}</th>
                  <th scope="col">{t('institutes.col.teachers')}</th>
                  <th scope="col">{t('institutes.col.classes')}</th>
                  <th scope="col">{t('institutes.col.practice')}</th>
                  <th scope="col"><span className="ds-sr-only">{t('institutes.col.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((i) => (
                  <tr key={i.name} data-testid={`institute-row-${i.name}`}>
                    <th scope="row">
                      <span className="inst-name">{i.title}</span>
                      <span className="muted inst-code">{i.code}{i.isDefault ? ` · ${t('institutes.default')}` : ''}</span>
                    </th>
                    <td><Badge tone={i.status === 'Active' ? 'success' : 'warning'}>{t(`institutes.status.${i.status}`)}</Badge></td>
                    <td>{formatNumber(i.counts.students)}{i.maxStudents ? ` / ${formatNumber(i.maxStudents)}` : ''}{i.warnings.includes('students') && <Badge tone="warning">{t('institutes.overLimit')}</Badge>}</td>
                    <td>{formatNumber(i.counts.teachers)}{i.maxTeachers ? ` / ${formatNumber(i.maxTeachers)}` : ''}{i.warnings.includes('teachers') && <Badge tone="warning">{t('institutes.overLimit')}</Badge>}</td>
                    <td>{formatNumber(i.counts.classes)}</td>
                    <td>{formatNumber(i.counts.practiceStudents + i.counts.practiceTeachers)}</td>
                    <td className="inst-row-actions">
                      <Button size="sm" iconStart={<Settings2 size={16} aria-hidden="true" />} onClick={() => switchInstitute(i.name, '/admin/institute').catch((e) => toast.error(errorText(e)))} aria-label={t('institutes.manage', { title: i.title })}>{t('institutes.manageShort')}</Button>
                      <Button size="sm" iconStart={<Pencil size={16} aria-hidden="true" />} onClick={() => setEditing({ institute: i.name })} aria-label={t('institutes.edit', { title: i.title })}>{t('institutes.editShort')}</Button>
                      <Button size="sm" iconStart={<KeyRound size={16} aria-hidden="true" />} onClick={() => setAdminFor(i)} aria-label={t('institutes.addAdminFor', { title: i.title })}>{t('institutes.addAdmin')}</Button>
                      <Button size="sm" loading={busy === i.name} iconStart={i.status === 'Active' ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />} onClick={() => toggle(i)} aria-label={t(i.status === 'Active' ? 'institutes.suspendFor' : 'institutes.activateFor', { title: i.title })}>
                        {t(i.status === 'Active' ? 'institutes.suspend' : 'institutes.activate')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <ProviderCard />
      {editing && <EditInstitute {...editing} onClose={() => setEditing(null)} onSaved={() => (setEditing(null), list.reload())} />}
      {adminFor && <AddAdmin institute={adminFor} onClose={() => setAdminFor(null)} onDone={() => list.reload()} />}
    </div>
  )
}

function EditInstitute({ institute, creating = false, onClose, onSaved }) {
  const { t } = useTranslation()
  const toast = useToast()
  const loaded = useAsync(() => (creating ? Promise.resolve(null) : getInstitute(institute)), [institute, creating])
  const [form, setForm] = useState(null)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const value = form ?? (loaded.data ? formFromInstitute(loaded.data) : creating ? emptyInstituteForm() : null)

  async function save() {
    const found = validateInstituteForm(value, { creating, platform: true })
    setErrors(found)
    if (Object.keys(found).length) return
    setSaving(true)
    setProblem('')
    try {
      await saveInstitute(payloadFromForm(value, { creating, platform: true }), creating ? undefined : institute)
      toast.success(t(creating ? 'institutes.created' : 'institutes.saved'))
      onSaved()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal wide title={t(creating ? 'institutes.new' : 'institutes.editTitle')} onClose={onClose} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} disabled={!value} onClick={save}>{t('common.save')}</Button></>}>
      {loaded.status === 'error' && <ErrorState message={errorText(loaded.error)} onRetry={loaded.reload} />}
      {problem && <Alert tone="error">{problem}</Alert>}
      {value ? <InstituteForm value={value} onChange={setForm} errors={errors} platform creating={creating} institute={creating ? undefined : institute} /> : loaded.status === 'loading' && <Skeleton height={200} />}
    </Modal>
  )
}

function AddAdmin({ institute, onClose, onDone }) {
  const { t } = useTranslation()
  const [user, setUser] = useState('')
  const [fullName, setFullName] = useState('')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const [result, setResult] = useState(null)

  async function add() {
    if (!user.trim()) return setProblem(t('institutes.admin.needUser'))
    setSaving(true)
    setProblem('')
    try {
      setResult(await addInstituteAdmin(institute.name, user.trim(), fullName.trim() || undefined))
      onDone()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={t('institutes.admin.title', { title: institute.title })} onClose={onClose} footer={result ? <Button variant="primary" onClick={onClose}>{t('common.close')}</Button> : <><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} onClick={add}>{t('institutes.admin.add')}</Button></>}>
      {result ? (
        <div>
          <Alert tone="success">{t('institutes.admin.done', { user: result.user })}</Alert>
          {result.temporaryPassword && (
            <div className="inst-password">
              <p>{t('institutes.admin.passwordOnce')}</p>
              <code data-testid="temporary-password" dir="ltr">{result.temporaryPassword}</code>
              <p className="muted">{t('institutes.admin.passwordRules')}</p>
            </div>
          )}
        </div>
      ) : (
        <>
          <p className="muted">{t('institutes.admin.hint')}</p>
          {problem && <Alert tone="error">{problem}</Alert>}
          <TextField label={t('institutes.admin.user')} value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" />
          <TextField label={t('institutes.admin.fullName')} hint={t('institutes.admin.fullNameHint')} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" />
        </>
      )}
    </Modal>
  )
}
