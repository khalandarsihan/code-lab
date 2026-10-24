import { BarChart3, CircleStop, Copy, Download, Eye, Pencil, Plus, Search, Send, Trash2, Unlock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { closeTest, deleteTest, duplicateTest, exportResultsCsv, listTests, publishTest, releaseResults } from '../adapters/teacherTestAdapter.js'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatDateTime, formatNumber } from '../i18n/format.js'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import { useToast } from '../ui/Toast.jsx'
import Tabs from '../ui/Tabs.jsx'
import { actionsFor, downloadText, filterTests, statusCounts } from './testForm.js'
import '../pages/pages.css'
import './teacher.css'
import './tests-teacher.css'

const TONE = { Draft: 'neutral', Scheduled: 'primary', Open: 'success', Closed: 'warning' }
export const statusKey = (s) => `teacherTests.status.${s}`

/** /teacher/tests - every test with its status, filters and quick actions. */
export default function TestsListPage() {
  const { t } = useTranslation()
  usePageTitle(t('teacherTests.list.title'))
  const toast = useToast()
  const { status, data, error, reload } = useAsync(() => listTests())
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [confirm, setConfirm] = useState(null) // { kind, test }
  const [busy, setBusy] = useState(false)

  const counts = useMemo(() => statusCounts(data ?? []), [data])
  const shown = useMemo(() => filterTests(data ?? [], { status: filter, query }), [data, filter, query])

  const run = async (work, doneKey) => {
    setBusy(true)
    try {
      await work()
      toast.success(t(doneKey))
      setConfirm(null)
      reload()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const act = {
    publish: (test) => run(() => publishTest(test.id), 'teacherTests.list.published'),
    close: (test) => run(() => closeTest(test.id), 'teacherTests.list.closed'),
    release: (test) => run(() => releaseResults(test.id), 'teacherTests.list.released'),
    delete: (test) => run(() => deleteTest(test.id), 'teacherTests.list.deleted'),
    duplicate: (test) => run(() => duplicateTest(test.id), 'teacherTests.list.duplicated'),
    export: async (test) => {
      try {
        const file = await exportResultsCsv(test.id)
        downloadText(file.filename, file.content)
      } catch (e) {
        toast.error(errorText(e))
      }
    },
  }

  const tabs = ['all', 'Draft', 'Scheduled', 'Open', 'Closed'].map((s) => ({ id: s, label: s === 'all' ? t('teacherTests.list.all') : t(statusKey(s)), count: counts[s] ?? 0 }))

  return (
    <div className="page">
      <header className="teacher-head">
        <div>
          <h1>{t('teacherTests.list.title')}</h1>
          <p className="muted">{t('teacherTests.list.intro')}</p>
        </div>
        <Button as={Link} to="/teacher/tests/new" variant="primary" iconStart={<Plus size={18} aria-hidden="true" />}>{t('teacherTests.list.new')}</Button>
      </header>

      {status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={26} width="30%" /><br /><Skeleton height={120} /></Card>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && data.length === 0 && (
        <Card>
          <EmptyState icon={<BarChart3 size={28} />} title={t('teacherTests.list.emptyTitle')} action={<Button as={Link} to="/teacher/tests/new" variant="primary">{t('teacherTests.list.new')}</Button>}>
            {t('teacherTests.list.empty')}
          </EmptyState>
        </Card>
      )}
      {status === 'ready' && data.length > 0 && (
        <>
          <div className="teacher-tools">
            <Tabs id="test-status" label={t('teacherTests.list.filterBy')} value={filter} onChange={setFilter} tabs={tabs} />
            <div className="search-box">
              <Search size={18} aria-hidden="true" />
              <label htmlFor="test-search" className="ds-sr-only">{t('teacherTests.list.search')}</label>
              <input id="test-search" type="search" placeholder={t('teacherTests.list.search')} value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
            </div>
          </div>
          <Card padding="none" className="table-card">
            <div className="table-scroll">
              <table className="student-table tests-table">
                <thead>
                  <tr>
                    <th scope="col">{t('teacherTests.list.colTest')}</th>
                    <th scope="col">{t('teacherTests.list.colStatus')}</th>
                    <th scope="col">{t('teacherTests.list.colClasses')}</th>
                    <th scope="col">{t('teacherTests.list.colWindow')}</th>
                    <th scope="col">{t('teacherTests.list.colProgress')}</th>
                    <th scope="col"><span className="ds-sr-only">{t('teacherTests.list.colActions')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((test) => {
                    const a = actionsFor(test)
                    return (
                      <tr key={test.id}>
                        <th scope="row" className="test-title-cell">
                          <Link to={a.results ? `/teacher/tests/${test.id}/results` : `/teacher/tests/${test.id}/edit`}>{test.title}</Link>
                          <span className="muted">{t('teacherTests.list.itemsMarks', { items: formatNumber(test.itemCount), marks: formatNumber(test.totalMarks) })}</span>
                        </th>
                        <td><Badge tone={TONE[test.status]}>{t(statusKey(test.status))}</Badge></td>
                        <td>{test.classes.map((c) => c.title).join(', ') || '—'}</td>
                        <td className="nowrap-small">{formatDateTime(test.startMs)}<br />{formatDateTime(test.endMs)}</td>
                        <td>{test.status === 'Draft' ? '—' : t('teacherTests.list.submittedCount', { submitted: formatNumber(test.counts.submitted), started: formatNumber(test.counts.started) })}</td>
                        <td>
                          <div className="row-actions">
                            {a.publish && <Button size="sm" variant="primary" iconStart={<Send size={14} aria-hidden="true" />} onClick={() => setConfirm({ kind: 'publish', test })}>{t('teacherTests.list.publish')}</Button>}
                            {a.results && <Button size="sm" as={Link} to={`/teacher/tests/${test.id}/results`} iconStart={<BarChart3 size={14} aria-hidden="true" />}>{t('teacherTests.list.results')}</Button>}
                            {a.release && <Button size="sm" iconStart={<Unlock size={14} aria-hidden="true" />} onClick={() => setConfirm({ kind: 'release', test })}>{t('teacherTests.list.release')}</Button>}
                            {a.close && <Button size="sm" iconStart={<CircleStop size={14} aria-hidden="true" />} onClick={() => setConfirm({ kind: 'close', test })}>{t('teacherTests.list.close')}</Button>}
                            <Button size="sm" as={Link} to={`/teacher/tests/${test.id}/edit`} iconStart={<Pencil size={14} aria-hidden="true" />}>{t('teacherTests.list.edit')}</Button>
                            <Button size="sm" as={Link} to={`/teacher/tests/${test.id}/preview`} iconStart={<Eye size={14} aria-hidden="true" />}>{t('teacherTests.list.preview')}</Button>
                            <Button size="sm" iconStart={<Copy size={14} aria-hidden="true" />} onClick={() => act.duplicate(test)}>{t('teacherTests.list.duplicate')}</Button>
                            {a.results && <Button size="sm" iconStart={<Download size={14} aria-hidden="true" />} onClick={() => act.export(test)}>{t('teacherTests.list.export')}</Button>}
                            {a.delete && <Button size="sm" variant="danger" iconStart={<Trash2 size={14} aria-hidden="true" />} onClick={() => setConfirm({ kind: 'delete', test })}>{t('teacherTests.list.delete')}</Button>}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {shown.length === 0 && <EmptyState compact title={t('teacherTests.list.noMatch')} />}
          </Card>
        </>
      )}

      {confirm && (
        <ConfirmDialog
          title={t(`teacherTests.confirm.${confirm.kind}Title`, { title: confirm.test.title })}
          message={t(`teacherTests.confirm.${confirm.kind}Message`)}
          confirmLabel={busy ? '…' : t(`teacherTests.confirm.${confirm.kind}Yes`)}
          cancelLabel={t('common.cancel')}
          onConfirm={() => act[confirm.kind](confirm.test)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  )
}
