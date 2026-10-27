import { Archive, Ban, CheckCheck, Eye, FileCheck, Mail, RefreshCw, Search, Settings2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  approveCertificates,
  certificateFileUrl,
  classZipUrl,
  getCertificateOverview,
  getEligibilityReport,
  listCertificates,
  previewUrl,
  reissueCertificate,
  revokeCertificate,
  sendCertificateEmail,
} from '../adapters/certificateAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { deskLink } from '../auth/deskLink.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatNumber, formatPercent } from '../i18n/format.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Modal from '../ui/Modal.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import Tabs, { TabPanel } from '../ui/Tabs.jsx'
import { useToast } from '../ui/Toast.jsx'
import { BAND_TONE, bulkTargets, canDownloadZip, CLASS_STATUS_TONE, cleanFilters, markText, STATUS_TONE } from './certificateStatus.js'
import '../pages/pages.css'
import '../teacher/teacher.css'
import './certificates.css'

const PAGE_SIZE = 25
const EMPTY_FILTERS = { organisation: '', className: '', course: '', status: '', search: '' }

/** /admin/certificates - for Certificate Managers and administrators: every certificate, bulk approve, preview, reissue, revoke, and the eligibility report. */
export default function AdminCertificatesPage() {
  const { t } = useTranslation()
  usePageTitle(t('certificates.admin.title'))
  const { session } = useAuth()
  const desk = deskLink(session)
  const [tab, setTab] = useState('list')
  const overview = useAsync(getCertificateOverview)

  return (
    <div className="page">
      <header className="teacher-head">
        <div>
          <h1>{t('certificates.admin.title')}</h1>
          <p className="muted">{t('certificates.admin.intro')}</p>
        </div>
      </header>

      {overview.status === 'error' && <ErrorState message={errorText(overview.error)} onRetry={overview.reload} />}
      {overview.status === 'ready' && <Warnings overview={overview.data} desk={desk} />}
      {overview.status === 'ready' && (
        <>
          <Tabs id="cert-admin" label={t('certificates.admin.title')} value={tab} onChange={setTab} tabs={[{ id: 'list', label: t('certificates.admin.tabs.list') }, { id: 'report', label: t('certificates.admin.tabs.report') }]} />
          <TabPanel id="cert-admin" tab={tab}>
            {tab === 'list' ? <CertificateList overview={overview.data} /> : <EligibilityReport overview={overview.data} />}
          </TabPanel>
        </>
      )}
      {overview.status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={26} width="30%" /><br /><Skeleton height={160} /></Card>}
    </div>
  )
}

function Warnings({ overview, desk }) {
  const { t } = useTranslation()
  const lacking = overview.coursesNotIssuing
  const noOrg = overview.classesWithoutOrganisation
  return (
    <div className="cert-warnings">
      {!overview.signingKeyConfigured && <Alert tone="error">{t('certificates.admin.keyMissing')}</Alert>}
      {lacking.length > 0 && (
        <Alert tone="info">
          <details open={lacking.length <= 3}>
            <summary><strong>{t('certificates.admin.notIssuingTitle')} ({lacking.length})</strong></summary>
            <ul data-testid="courses-not-issuing">
              {lacking.map((c) => <li key={c.course}>{t('certificates.admin.notIssuingItem', { title: c.title, reason: t(`certificates.admin.reason.${c.reason}`) })}</li>)}
            </ul>
          </details>
        </Alert>
      )}
      {noOrg.length > 0 && (
        <Alert tone="info">
          <strong>{t('certificates.admin.noOrgTitle')}</strong>
          <ul>{noOrg.map((c) => <li key={c.name}>{c.title}</li>)}</ul>
        </Alert>
      )}
      {desk && (
        <p className="cert-links">
          <Settings2 size={16} aria-hidden="true" />
          <a className="ds-link" href={`${desk}/lab-certificate-settings`}>{t('certificates.admin.settingsLink')}</a>
          <a className="ds-link" href={`${desk}/lab-organisation`}>{t('certificates.admin.organisationsLink')}</a>
          <a className="ds-link" href={`${desk}/lab-course`}>{t('certificates.admin.coursesLink')}</a>
        </p>
      )}
    </div>
  )
}

function CertificateList({ overview }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState(() => new Set())
  const [busy, setBusy] = useState(false)
  const [failures, setFailures] = useState([])
  const [revoking, setRevoking] = useState(null)
  const key = JSON.stringify(cleanFilters(filters))
  const { status, data, error, reload } = useAsync(() => listCertificates(filters, { limit: PAGE_SIZE, offset: page * PAGE_SIZE }), [key, page])
  const rows = data?.rows ?? []
  const targets = useMemo(() => bulkTargets(rows, selected), [rows, selected])

  // typing in the search box waits a moment before asking the server
  useEffect(() => {
    const id = setTimeout(() => (setFilters((f) => (f.search === search ? f : { ...f, search })), setPage(0)), 300)
    return () => clearTimeout(id)
  }, [search])
  useEffect(() => setSelected(new Set()), [key, page])

  const setFilter = (name) => (e) => {
    setFilters((f) => ({ ...f, [name]: e.target.value }))
    setPage(0)
  }
  const toggle = (name) => setSelected((s) => (s.has(name) ? new Set([...s].filter((n) => n !== name)) : new Set(s).add(name)))
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.name))
  const toggleAll = () => setSelected(allOnPage ? new Set() : new Set(rows.map((r) => r.name)))

  const run = useCallback(
    async (work) => {
      setBusy(true)
      try {
        await work()
      } catch (e) {
        toast.error(errorText(e))
      } finally {
        setBusy(false)
      }
    },
    [toast],
  )

  const approve = (email) =>
    run(async () => {
      const result = await approveCertificates(targets.approve, email)
      setFailures(result.failed ?? [])
      toast.success(t('certificates.admin.approvedToast', { count: result.approved.length }))
      setSelected(new Set())
      reload()
    })
  const emailSelected = () =>
    run(async () => {
      let sent = 0
      let skipped = 0
      for (const name of targets.email) {
        const result = await sendCertificateEmail(name)
        if (result.sent) sent += 1
        else skipped += 1
      }
      toast.success(t('certificates.admin.emailedToast', { sent, skipped }))
      setSelected(new Set())
      reload()
    })
  const reissue = (cert) =>
    run(async () => {
      const result = await reissueCertificate(cert.name)
      toast.success(t('certificates.admin.reissuedToast', { revision: result.revision }))
      reload()
    })

  return (
    <>
      <div className="cert-filters" role="search" aria-label={t('certificates.admin.filters.label')}>
        <label>{t('certificates.admin.filters.organisation')}
          <select value={filters.organisation} onChange={setFilter('organisation')}>
            <option value="">{t('certificates.admin.filters.all')}</option>
            {overview.organisations.map((o) => <option key={o.name} value={o.name}>{o.title}</option>)}
          </select>
        </label>
        <label>{t('certificates.admin.filters.class')}
          <select value={filters.className} onChange={setFilter('className')}>
            <option value="">{t('certificates.admin.filters.all')}</option>
            {overview.classes.map((c) => <option key={c.name} value={c.name}>{c.title}</option>)}
          </select>
        </label>
        <label>{t('certificates.admin.filters.course')}
          <select value={filters.course} onChange={setFilter('course')}>
            <option value="">{t('certificates.admin.filters.all')}</option>
            {overview.courses.map((c) => <option key={c.name} value={c.name}>{c.title}</option>)}
          </select>
        </label>
        <label>{t('certificates.admin.filters.status')}
          <select value={filters.status} onChange={setFilter('status')}>
            <option value="">{t('certificates.admin.filters.all')}</option>
            {['Draft', 'Approved', 'Revoked'].map((s) => <option key={s} value={s}>{t(`certificates.status.${s}`)}{data?.counts ? ` (${formatNumber(data.counts[s] ?? 0)})` : ''}</option>)}
          </select>
        </label>
        <div className="search-box">
          <Search size={18} aria-hidden="true" />
          <label htmlFor="cert-search" className="ds-sr-only">{t('certificates.admin.filters.search')}</label>
          <input id="cert-search" type="search" placeholder={t('certificates.admin.filters.search')} value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
        </div>
      </div>

      {failures.length > 0 && (
        <Alert tone="error">
          {t('certificates.admin.failedTitle', { count: failures.length })}
          <ul className="cert-failures">{failures.map((f) => <li key={f.name}>{f.reason}</li>)}</ul>
        </Alert>
      )}

      <div className="cert-bulk" role="group" aria-label={t('certificates.admin.bulk.label')}>
        <strong aria-live="polite">{t('certificates.admin.bulk.selected', { count: targets.count })}</strong>
        <Button variant="primary" size="sm" disabled={!targets.approve.length || busy} loading={busy} onClick={() => approve(false)} iconStart={<CheckCheck size={16} aria-hidden="true" />}>
          {t('certificates.admin.bulk.approve', { count: targets.approve.length })}
        </Button>
        <Button size="sm" disabled={!targets.approve.length || busy} onClick={() => approve(true)} iconStart={<Mail size={16} aria-hidden="true" />}>
          {t('certificates.admin.bulk.approveEmail')}
        </Button>
        <Button size="sm" disabled={!targets.email.length || busy} onClick={emailSelected} iconStart={<Mail size={16} aria-hidden="true" />}>
          {t('certificates.admin.bulk.email', { count: targets.email.length })}
        </Button>
        {canDownloadZip(filters) ? (
          <Button as="a" size="sm" href={classZipUrl(filters.className, filters.course)} iconStart={<Archive size={16} aria-hidden="true" />}>{t('certificates.admin.bulk.zip')}</Button>
        ) : (
          <Button size="sm" disabled title={t('certificates.admin.bulk.zipHint')} iconStart={<Archive size={16} aria-hidden="true" />}>{t('certificates.admin.bulk.zip')}</Button>
        )}
      </div>

      {status === 'loading' && !data && <Card padding="md" aria-busy="true"><Skeleton height={26} width="30%" /><br /><Skeleton height={160} /></Card>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {data && rows.length === 0 && (
        <Card><EmptyState icon={<FileCheck size={28} />} title={t('certificates.admin.emptyTitle')}>{t('certificates.admin.empty')}</EmptyState></Card>
      )}
      {data && rows.length > 0 && (
        <Card padding="none" className="table-card">
          <div className="table-scroll">
            <table className="student-table cert-table">
              <caption className="ds-sr-only">{t('certificates.admin.tableCaption')}</caption>
              <thead>
                <tr>
                  <th scope="col" className="check"><input type="checkbox" checked={allOnPage} onChange={toggleAll} aria-label={t('certificates.admin.selectAll')} /></th>
                  <th scope="col">{t('certificates.admin.col.student')}</th>
                  <th scope="col">{t('certificates.admin.col.course')}</th>
                  <th scope="col">{t('certificates.admin.col.class')}</th>
                  <th scope="col">{t('certificates.admin.col.organisation')}</th>
                  <th scope="col">{t('certificates.admin.col.result')}</th>
                  <th scope="col">{t('certificates.admin.col.id')}</th>
                  <th scope="col">{t('certificates.admin.col.status')}</th>
                  <th scope="col">{t('certificates.admin.col.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name} data-status={r.status}>
                    <td className="check"><input type="checkbox" checked={selected.has(r.name)} onChange={() => toggle(r.name)} aria-label={t('certificates.admin.select', { name: r.fullName, course: r.courseTitle })} /></td>
                    <th scope="row" className="wrap">{r.fullName}</th>
                    <td className="wrap">{r.courseTitle}</td>
                    <td className="wrap">{r.classTitle}</td>
                    <td className="wrap">{r.organisationTitle}</td>
                    <td>
                      <Badge tone={BAND_TONE[r.band] ?? 'neutral'}>{t(`certificates.band.${r.band}`, { defaultValue: r.band })}</Badge>{' '}
                      <bdi dir="ltr">{markText(r, formatNumber, formatPercent)}</bdi>
                    </td>
                    <td><bdi dir="ltr" className="cert-id">{r.certificateId}</bdi>{r.revision > 1 && <span className="muted"> r{r.revision}</span>}</td>
                    <td>
                      <Badge tone={STATUS_TONE[r.status]}>{t(`certificates.status.${r.status}`)}</Badge>
                      {r.status === 'Revoked' && r.revokedReason && <div className="muted" title={r.revokedReason}>{r.revokedReason}</div>}
                    </td>
                    <td>
                      <div className="row-actions">
                        <Button as="a" size="sm" variant="ghost" target="_blank" rel="noopener"
                          href={r.status === 'Draft' ? previewUrl(r.name) : certificateFileUrl(r.name, 'pdf', true)}
                          aria-label={t('certificates.admin.previewFor', { name: r.fullName })} iconStart={<Eye size={16} aria-hidden="true" />}>
                          {t('certificates.admin.preview')}
                        </Button>
                        {r.status === 'Approved' && (
                          <>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => reissue(r)} aria-label={t('certificates.admin.reissueFor', { name: r.fullName })} iconStart={<RefreshCw size={16} aria-hidden="true" />}>{t('certificates.admin.reissue')}</Button>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRevoking(r)} aria-label={t('certificates.admin.revokeFor', { name: r.fullName })} iconStart={<Ban size={16} aria-hidden="true" />}>{t('certificates.admin.revoke')}</Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cert-pager">
            <span className="muted">{t('certificates.admin.pageInfo', { from: page * PAGE_SIZE + 1, to: page * PAGE_SIZE + rows.length, total: data.total })}</span>
            <Button size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>{t('common.previous')}</Button>
            <Button size="sm" disabled={(page + 1) * PAGE_SIZE >= data.total} onClick={() => setPage((p) => p + 1)}>{t('common.next')}</Button>
          </div>
        </Card>
      )}

      {revoking && <RevokeDialog cert={revoking} onClose={() => setRevoking(null)} onDone={() => (setRevoking(null), reload())} />}
    </>
  )
}

/** A reason is required: it is kept in the certificate's history. */
function RevokeDialog({ cert, onClose, onDone }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const submit = async () => {
    if (!reason.trim()) return setProblem(t('certificates.admin.reasonRequired'))
    setBusy(true)
    try {
      await revokeCertificate(cert.name, reason.trim())
      toast.success(t('certificates.admin.revokedToast'))
      onDone()
    } catch (e) {
      setProblem(errorText(e))
      setBusy(false)
    }
  }
  return (
    <Modal
      title={t('certificates.admin.revokeTitle', { name: cert.fullName })}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="danger" loading={busy} onClick={submit}>{t('certificates.admin.revokeConfirm')}</Button>
        </>
      }
    >
      <p>{t('certificates.admin.revokeBody', { course: cert.courseTitle })}</p>
      <label htmlFor="revoke-reason">{t('certificates.admin.reasonLabel')}</label>
      <textarea id="revoke-reason" className="cert-reason" value={reason} onChange={(e) => (setReason(e.target.value), setProblem(null))} maxLength={500} required aria-invalid={Boolean(problem)} aria-describedby={problem ? 'revoke-problem' : undefined} />
      {problem && <p id="revoke-problem" role="alert" className="ds-field-error">{problem}</p>}
    </Modal>
  )
}

function EligibilityReport({ overview }) {
  const { t } = useTranslation()
  const [course, setCourse] = useState('')
  const [className, setClassName] = useState('')
  const { status, data, error, reload } = useAsync(() => getEligibilityReport({ course: course || undefined, className: className || undefined }), [course, className])
  const issuing = overview.courses.filter((c) => c.issues)
  const labels = { not_eligible: t('certificates.class.status.not_eligible'), waiting: t('certificates.class.status.waiting'), approved: t('certificates.class.status.approved'), revoked: t('certificates.class.status.revoked') }

  return (
    <>
      <div className="cert-filters">
        <label>{t('certificates.admin.filters.course')}
          <select value={course} onChange={(e) => setCourse(e.target.value)}>
            <option value="">{t('certificates.admin.filters.all')}</option>
            {issuing.map((c) => <option key={c.name} value={c.name}>{c.title}</option>)}
          </select>
        </label>
        <label>{t('certificates.admin.filters.class')}
          <select value={className} onChange={(e) => setClassName(e.target.value)}>
            <option value="">{t('certificates.admin.filters.all')}</option>
            {overview.classes.map((c) => <option key={c.name} value={c.name}>{c.title}</option>)}
          </select>
        </label>
      </div>
      {status === 'loading' && !data && <Card padding="md" aria-busy="true"><Skeleton height={160} /></Card>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {data && (
        <>
          <p className="muted" data-testid="report-counts">
            {Object.entries(labels).map(([k, label]) => `${label}: ${formatNumber(data.counts[k] ?? 0)}`).join(' · ')}
          </p>
          {data.rows.length === 0 ? (
            <Card><EmptyState compact icon={<FileCheck size={26} />} title={t('certificates.admin.reportEmpty')} /></Card>
          ) : (
            <Card padding="none" className="table-card">
              <div className="table-scroll">
                <table className="student-table cert-table">
                  <caption className="ds-sr-only">{t('certificates.admin.reportCaption')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('certificates.admin.col.student')}</th>
                      <th scope="col">{t('certificates.admin.col.course')}</th>
                      <th scope="col">{t('certificates.admin.col.status')}</th>
                      <th scope="col">{t('certificates.admin.col.tasks')}</th>
                      <th scope="col">{t('certificates.admin.col.finalTest')}</th>
                      <th scope="col">{t('certificates.admin.col.missing')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={`${r.student}-${r.course}`}>
                        <th scope="row" className="wrap">{r.fullName}</th>
                        <td className="wrap">{r.courseTitle}</td>
                        <td><Badge tone={CLASS_STATUS_TONE[r.status]}>{labels[r.status]}</Badge></td>
                        <td><bdi dir="ltr">{formatNumber(r.tasksPassed)} / {formatNumber(r.tasksTotal)}</bdi></td>
                        <td>{r.percentage == null ? '—' : <bdi dir="ltr">{formatPercent(r.percentage)}</bdi>}</td>
                        <td className="wrap">{r.missing.length ? r.missing.map((m) => t(`certificates.missing.${m}`)).join(', ') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </>
  )
}

export { CertificateList, EligibilityReport }
