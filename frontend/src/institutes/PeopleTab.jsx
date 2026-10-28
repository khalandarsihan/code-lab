import { BookOpen, CalendarClock, Download, KeyRound, Plus, Search, UserMinus } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { endInstituteMembership, listCourseChoices, listMemberships, resetMemberPasswords, saveMembership, searchUsers, setMembershipAccess, setMembershipCourses } from '../adapters/rosterAdapter.js'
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
import { useAuth } from '../auth/AuthContext.jsx'
import { download } from './download.js'
import { credentialsCsv, MEMBERSHIP_ROLES } from './forms.js'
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
  const [picked, setPicked] = useState([]) // membership names ticked in the table
  const [dating, setDating] = useState(null) // memberships whose last day is being set (this also brings ended ones back)
  const [resetting, setResetting] = useState(null) // memberships whose passwords are about to be reset
  const { session } = useAuth()
  const canReset = (m) => m.active && (m.role !== 'Institute Admin' || session?.platformAdmin)
  const canDate = (m) => m.role !== 'Institute Admin' || session?.platformAdmin
  const [choosing, setChoosing] = useState(null) // memberships (students) whose courses are being chosen
  const isStudent = (m) => m.role === 'Student'
  const list = useAsync(() => listMemberships({ role: role || undefined, status: status || undefined, search: search.trim() || undefined }), [role, status, search])

  const everyone = list.data ?? []
  const ticked = everyone.filter((m) => picked.includes(m.name))
  const forReset = ticked.filter(canReset)
  const forCourses = ticked.filter((m) => isStudent(m) && m.active)
  const forDates = ticked.filter(canDate)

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
        <div className="inst-actions">
          <Button iconStart={<CalendarClock size={18} aria-hidden="true" />} disabled={!forDates.length} onClick={() => setDating(forDates)} data-testid="dates-selected">{t('instituteAdmin.access.forSelected', { count: forDates.length })}</Button>
          <Button iconStart={<KeyRound size={18} aria-hidden="true" />} disabled={!forReset.length} onClick={() => setResetting(forReset)} data-testid="reset-selected">{t('instituteAdmin.reset.forSelected', { count: forReset.length })}</Button>
          <Button iconStart={<BookOpen size={18} aria-hidden="true" />} disabled={!forCourses.length} onClick={() => setChoosing(forCourses)} data-testid="choose-courses-selected">{t('instituteAdmin.courses.forSelected', { count: forCourses.length })}</Button>
          <Button variant="primary" iconStart={<Plus size={18} aria-hidden="true" />} onClick={() => setAdding(true)}>{t('instituteAdmin.people.add')}</Button>
        </div>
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
                  <th scope="col">
                    <input type="checkbox" aria-label={t('instituteAdmin.access.selectAll')} checked={everyone.length > 0 && picked.length === everyone.length}
                      onChange={(e) => setPicked(e.target.checked ? everyone.map((m) => m.name) : [])} disabled={!everyone.length} data-testid="pick-all" />
                  </th>
                  <th scope="col">{t('instituteAdmin.people.col.person')}</th>
                  <th scope="col">{t('instituteAdmin.people.col.username')}</th>
                  <th scope="col">{t('instituteAdmin.people.role')}</th>
                  <th scope="col">{t('instituteAdmin.courses.col')}</th>
                  <th scope="col">{t('instituteAdmin.people.status')}</th>
                  <th scope="col">{t('instituteAdmin.people.col.note')}</th>
                  <th scope="col"><span className="ds-sr-only">{t('institutes.col.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((m) => (
                  <tr key={m.name}>
                    <td>
                      <input type="checkbox" aria-label={t('instituteAdmin.courses.pick', { name: m.fullName })} checked={picked.includes(m.name)}
                        onChange={(e) => setPicked(e.target.checked ? [...picked, m.name] : picked.filter((n) => n !== m.name))} data-testid={`pick-${m.name}`} />
                    </td>
                    <th scope="row">{m.fullName}</th>
                    <td dir="ltr">{m.username || m.user}</td>
                    <td>{rolesText(t, [m.role])}{m.isPractice && <Badge tone="warning">{t('instituteAdmin.classes.practice')}</Badge>}</td>
                    <td>{isStudent(m) ? (m.courses?.length ? t('instituteAdmin.courses.some', { count: m.courses.length }) : <span className="muted">{t('instituteAdmin.courses.all')}</span>) : null}</td>
                    <td><Badge tone={m.active ? 'success' : 'neutral'}>{t(m.active ? 'instituteAdmin.people.active' : 'instituteAdmin.people.endedStatus')}</Badge>{m.endDate ? <span className="muted"> {m.endDate}</span> : null}</td>
                    <td>{m.note}</td>
                    <td className="inst-row-actions">
                      {isStudent(m) && m.active && <Button size="sm" iconStart={<BookOpen size={16} aria-hidden="true" />} onClick={() => setChoosing([m])} aria-label={t('instituteAdmin.courses.chooseFor', { name: m.fullName })}>{t('instituteAdmin.courses.choose')}</Button>}
                      {!m.active && canDate(m) && <Button size="sm" iconStart={<CalendarClock size={16} aria-hidden="true" />} onClick={() => setDating([m])} aria-label={t('instituteAdmin.access.bringBackFor', { name: m.fullName })}>{t('instituteAdmin.access.bringBack')}</Button>}
                      {canReset(m) && <Button size="sm" iconStart={<KeyRound size={16} aria-hidden="true" />} onClick={() => setResetting([m])} aria-label={t('instituteAdmin.reset.for', { name: m.fullName })}>{t('instituteAdmin.reset.button')}</Button>}
                      {m.active && <Button size="sm" iconStart={<UserMinus size={16} aria-hidden="true" />} onClick={() => setEnding(m)} aria-label={t('instituteAdmin.people.endFor', { name: m.fullName, role: rolesText(t, [m.role]) })}>{t('instituteAdmin.people.end')}</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {dating && <SetAccess people={dating} onClose={() => setDating(null)} onSaved={() => (setDating(null), setPicked([]), list.reload(), onChanged())} />}
      {resetting && <ResetPasswords people={resetting} onClose={() => setResetting(null)} onDone={() => setPicked([])} />}
      {choosing && <ChooseCourses people={choosing} onClose={() => setChoosing(null)} onSaved={() => (setChoosing(null), setPicked([]), list.reload())} />}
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
        <UserSuggest label={t('instituteAdmin.people.user')} value={form.user} onChange={(user) => setForm({ ...form, user })} />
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

/** The username box of Add a role: from two letters on it suggests people (by name or username); choosing one fills in their username. */
function UserSuggest({ label, value, onChange }) {
  const listId = useId()
  const [options, setOptions] = useState([])
  useEffect(() => {
    const text = value.trim()
    if (text.length < 2) return setOptions([])
    let current = true
    const timer = setTimeout(() => {
      searchUsers(text).then((found) => current && setOptions(found)).catch(() => current && setOptions([]))
    }, 200)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [value])
  return (
    <>
      <TextField label={label} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" list={listId} required data-testid="user-input" />
      <datalist id={listId} data-testid="user-suggestions">
        {options.map((o) => <option key={o.user} value={o.username || o.user}>{o.fullName}</option>)}
      </datalist>
    </>
  )
}

/** Tick the courses these students may open; ticking none (or "all courses") gives them every course. Takes effect at once. */
function ChooseCourses({ people, onClose, onSaved }) {
  const { t } = useTranslation()
  const toast = useToast()
  const choices = useAsync(listCourseChoices)
  const first = people[0].courses ?? []
  const same = people.every((p) => JSON.stringify(p.courses ?? []) === JSON.stringify(first))
  const [all, setAll] = useState(same ? first.length === 0 : true)
  const [chosen, setChosen] = useState(same ? first : [])
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')

  async function save() {
    if (!all && chosen.length === 0) return setProblem(t('instituteAdmin.courses.needOne'))
    setSaving(true)
    setProblem('')
    try {
      await setMembershipCourses(people.map((p) => p.name), all ? [] : chosen)
      toast.success(t('instituteAdmin.courses.saved', { count: people.length }))
      onSaved()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  const title = people.length === 1 ? t('instituteAdmin.courses.titleOne', { name: people[0].fullName }) : t('instituteAdmin.courses.titleMany', { count: people.length })
  return (
    <Modal title={title} onClose={onClose} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} onClick={save}>{t('common.save')}</Button></>}>
      <p className="muted">{t('instituteAdmin.courses.hint')}</p>
      {!same && <Alert tone="info">{t('instituteAdmin.courses.differ')}</Alert>}
      {problem && <Alert tone="error">{problem}</Alert>}
      {choices.status === 'loading' && <Skeleton height={120} />}
      {choices.status === 'error' && <ErrorState message={errorText(choices.error)} onRetry={choices.reload} />}
      {choices.status === 'ready' && (
        <fieldset className="inst-courses" data-testid="course-choices">
          <label className="inst-check">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} data-testid="all-courses" />
            <span><strong>{t('instituteAdmin.courses.allCourses')}</strong></span>
          </label>
          {choices.data.map((c) => (
            <label key={c.slug} className="inst-check">
              <input type="checkbox" disabled={all} checked={all || chosen.includes(c.slug)} data-testid={`course-${c.slug}`}
                onChange={(e) => setChosen(e.target.checked ? [...chosen, c.slug] : chosen.filter((x) => x !== c.slug))} />
              <span>{c.title}{c.gradeBand ? <span className="muted"> · {c.gradeBand}</span> : null}</span>
            </label>
          ))}
        </fieldset>
      )}
    </Modal>
  )
}

/** Confirm, then make new one-time passwords. They are shown here once (and as a downloadable sheet); the server stores none of them. */
function ResetPasswords({ people, onClose, onDone }) {
  const { t } = useTranslation()
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const [result, setResult] = useState(null)

  async function run() {
    setSaving(true)
    setProblem('')
    try {
      setResult((await resetMemberPasswords(people.map((p) => p.name))).reset)
      onDone()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  if (result) {
    const rows = result.map((r) => ({ username: r.username, fullName: r.fullName, role: r.role, class: '', temporaryPassword: r.temporaryPassword }))
    return (
      <Modal wide title={t('instituteAdmin.reset.doneTitle')} onClose={onClose} footer={<><Button iconStart={<Download size={18} aria-hidden="true" />} onClick={() => download(`passwords-${new Date().toISOString().slice(0, 10)}.csv`, credentialsCsv(rows))} data-testid="download-passwords">{t('instituteAdmin.reset.download')}</Button><Button variant="primary" onClick={onClose}>{t('common.close')}</Button></>}>
        <Alert tone="warning">{t('instituteAdmin.reset.once')}</Alert>
        <div className="table-scroll">
          <table className="student-table" data-testid="reset-result">
            <thead><tr><th scope="col">{t('instituteAdmin.people.col.person')}</th><th scope="col">{t('instituteAdmin.people.col.username')}</th><th scope="col">{t('instituteAdmin.reset.password')}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.username}><th scope="row">{r.fullName}</th><td dir="ltr">{r.username}</td><td dir="ltr"><code>{r.temporaryPassword}</code></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    )
  }
  const title = people.length === 1 ? t('instituteAdmin.reset.titleOne', { name: people[0].fullName }) : t('instituteAdmin.reset.titleMany', { count: people.length })
  return (
    <Modal title={title} onClose={onClose} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} onClick={run} data-testid="confirm-reset">{t('instituteAdmin.reset.confirm')}</Button></>}>
      <p>{t('instituteAdmin.reset.text')}</p>
      {problem && <Alert tone="error">{problem}</Alert>}
    </Modal>
  )
}

/** Set the last day for these people (empty = no last day). Saving also brings ended memberships back; nothing else about them changes. */
function SetAccess({ people, onClose, onSaved }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [endDate, setEndDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const ended = people.filter((p) => !p.active).length

  async function save() {
    setSaving(true)
    setProblem('')
    try {
      await setMembershipAccess(people.map((p) => p.name), endDate || undefined)
      toast.success(t('instituteAdmin.access.saved', { count: people.length }))
      onSaved()
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setSaving(false)
    }
  }

  const title = people.length === 1 ? t('instituteAdmin.access.titleOne', { name: people[0].fullName }) : t('instituteAdmin.access.titleMany', { count: people.length })
  return (
    <Modal title={title} onClose={onClose} footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} onClick={save} data-testid="save-access">{t('common.save')}</Button></>}>
      <p>{t('instituteAdmin.access.text')}</p>
      {ended > 0 && <Alert tone="info">{t('instituteAdmin.access.endedNote', { count: ended })}</Alert>}
      {problem && <Alert tone="error">{problem}</Alert>}
      <TextField label={t('instituteAdmin.people.endDate')} hint={t('instituteAdmin.access.hint')} type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} data-testid="access-end-date" />
    </Modal>
  )
}
