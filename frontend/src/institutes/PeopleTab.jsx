import { Plus, Search, UserMinus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { endInstituteMembership, listMemberships, saveMembership } from '../adapters/rosterAdapter.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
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
import { MEMBERSHIP_ROLES } from './forms.js'
import { rolesText } from '../layout/InstituteSwitcher.jsx'

/** Everyone who has (or had) a role in this institute: add a role to a person, end a membership. Ending takes access away at once. */
export default function PeopleTab({ onChanged }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('Active')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [ending, setEnding] = useState(null)
  const list = useAsync(() => listMemberships({ role: role || undefined, status: status || undefined, search: search.trim() || undefined }), [role, status, search])

  async function end(m) {
    try {
      await endInstituteMembership(m.name)
      toast.success(t('instituteAdmin.people.ended', { name: m.fullName }))
      setEnding(null)
      list.reload()
      onChanged()
    } catch (e) {
      setEnding(null)
      toast.error(errorText(e))
    }
  }

  return (
    <div className="inst-tab">
      <div className="inst-toolbar">
        <div className="inst-toolbar">
          <div className="search-box">
            <Search size={18} aria-hidden="true" />
            <label htmlFor="people-search" className="ds-sr-only">{t('instituteAdmin.people.search')}</label>
            <input id="people-search" type="search" placeholder={t('instituteAdmin.people.search')} value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
          </div>
          <label className="inst-field">
            <span>{t('instituteAdmin.people.role')}</span>
            <select className="inst-select" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">{t('instituteAdmin.people.anyRole')}</option>
              {MEMBERSHIP_ROLES.map((r) => <option key={r} value={r}>{rolesText(t, [r])}</option>)}
            </select>
          </label>
          <label className="inst-field">
            <span>{t('instituteAdmin.people.status')}</span>
            <select className="inst-select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="Active">{t('instituteAdmin.people.active')}</option>
              <option value="Ended">{t('instituteAdmin.people.endedStatus')}</option>
              <option value="">{t('instituteAdmin.people.anyStatus')}</option>
            </select>
          </label>
        </div>
        <Button variant="primary" iconStart={<Plus size={18} aria-hidden="true" />} onClick={() => setAdding(true)}>{t('instituteAdmin.people.add')}</Button>
      </div>
      {list.status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={120} /></Card>}
      {list.status === 'error' && <ErrorState message={errorText(list.error)} onRetry={list.reload} />}
      {list.status === 'ready' && list.data.length === 0 && <Card><EmptyState compact title={t('instituteAdmin.people.none')} /></Card>}
      {list.status === 'ready' && list.data.length > 0 && (
        <Card padding="none" className="table-card">
          <div className="table-scroll">
            <table className="student-table" data-testid="people-table">
              <caption className="ds-sr-only">{t('instituteAdmin.tabs.people')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('instituteAdmin.people.col.person')}</th>
                  <th scope="col">{t('instituteAdmin.people.col.username')}</th>
                  <th scope="col">{t('instituteAdmin.people.role')}</th>
                  <th scope="col">{t('instituteAdmin.people.status')}</th>
                  <th scope="col">{t('instituteAdmin.people.col.note')}</th>
                  <th scope="col"><span className="ds-sr-only">{t('institutes.col.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((m) => (
                  <tr key={m.name}>
                    <th scope="row">{m.fullName}</th>
                    <td dir="ltr">{m.username || m.user}</td>
                    <td>{rolesText(t, [m.role])}{m.isPractice && <Badge tone="warning">{t('instituteAdmin.classes.practice')}</Badge>}</td>
                    <td><Badge tone={m.active ? 'success' : 'neutral'}>{t(m.active ? 'instituteAdmin.people.active' : 'instituteAdmin.people.endedStatus')}</Badge>{m.endDate ? <span className="muted"> {m.endDate}</span> : null}</td>
                    <td>{m.note}</td>
                    <td className="inst-row-actions">
                      {m.active && <Button size="sm" iconStart={<UserMinus size={16} aria-hidden="true" />} onClick={() => setEnding(m)} aria-label={t('instituteAdmin.people.endFor', { name: m.fullName, role: rolesText(t, [m.role]) })}>{t('instituteAdmin.people.end')}</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {adding && <AddMembership onClose={() => setAdding(false)} onSaved={() => (setAdding(false), list.reload(), onChanged())} />}
      {ending && (
        <Modal title={t('instituteAdmin.people.endTitle')} onClose={() => setEnding(null)} footer={<><Button onClick={() => setEnding(null)}>{t('common.cancel')}</Button><Button variant="danger" onClick={() => end(ending)}>{t('instituteAdmin.people.endConfirm')}</Button></>}>
          <p>{t('instituteAdmin.people.endText', { name: ending.fullName, role: rolesText(t, [ending.role]) })}</p>
        </Modal>
      )}
    </div>
  )
}

function AddMembership({ onClose, onSaved }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [form, setForm] = useState({ user: '', role: 'Student', isPractice: false, note: '', startDate: '', endDate: '' })
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function save() {
    if (!form.user.trim()) return setProblem(t('instituteAdmin.people.needUser'))
    setSaving(true)
    setProblem('')
    try {
      const out = await saveMembership({ ...form, user: form.user.trim(), startDate: form.startDate || undefined, endDate: form.endDate || undefined })
      toast.success(t('instituteAdmin.people.saved'))
      if (out.warnings?.length) toast.info?.(t('instituteAdmin.people.limitWarning'))
      onSaved()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={t('instituteAdmin.people.add')} onClose={onClose} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} onClick={save}>{t('common.save')}</Button></>}>
      <p className="muted">{t('instituteAdmin.people.addHint')}</p>
      {problem && <Alert tone="error">{problem}</Alert>}
      <div className="inst-form">
        <TextField label={t('instituteAdmin.people.user')} value={form.user} onChange={set('user')} autoComplete="off" required />
        <label className="inst-field">
          <span>{t('instituteAdmin.people.role')}</span>
          <select className="inst-select" value={form.role} onChange={set('role')}>
            {MEMBERSHIP_ROLES.map((r) => <option key={r} value={r}>{rolesText(t, [r])}</option>)}
          </select>
        </label>
        <div className="inst-row">
          <TextField label={t('instituteAdmin.people.start')} type="date" value={form.startDate} onChange={set('startDate')} />
          <TextField label={t('instituteAdmin.people.endDate')} type="date" value={form.endDate} onChange={set('endDate')} />
        </div>
        <TextField label={t('instituteAdmin.people.note')} hint={t('instituteAdmin.people.noteHint')} value={form.note} onChange={set('note')} />
        <label className="inst-check">
          <input type="checkbox" checked={form.isPractice} onChange={set('isPractice')} />
          <span>{t('instituteAdmin.people.practice')}</span>
        </label>
      </div>
    </Modal>
  )
}
