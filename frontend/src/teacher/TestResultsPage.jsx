import { Download, RotateCcw, Unlock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { exportResultsCsv, getTestResults, releaseResults, retryMarking } from '../adapters/teacherTestAdapter.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatDateTime, formatNumber, formatPercent } from '../i18n/format.js'
import Avatar from '../ui/Avatar.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import { useToast } from '../ui/Toast.jsx'
import AttemptDrawer from './AttemptDrawer.jsx'
import ScoreChart from './ScoreChart.jsx'
import { downloadText } from './testForm.js'
import '../pages/pages.css'
import './teacher.css'
import './tests-teacher.css'

const minutes = (seconds) => (seconds == null ? '—' : formatNumber(Math.round(seconds / 6) / 10))

/** /teacher/tests/:testId/results - summary, chart, the student table, and per-student detail. */
export default function TestResultsPage() {
  const { testId } = useParams()
  const { t } = useTranslation()
  const toast = useToast()
  const { status, data, error, reload } = useAsync(() => getTestResults(testId), [testId])
  usePageTitle(data?.test.title ?? t('teacherTests.results.title'))
  const [open, setOpen] = useState(null)
  const students = data?.students ?? []
  const anyMarking = useMemo(() => students.some((s) => s.status === 'Marking'), [students])

  const act = async (work, ok) => {
    try {
      await work()
      toast.success(t(ok))
      reload()
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  const exportCsv = async () => {
    try {
      const f = await exportResultsCsv(testId)
      downloadText(f.filename, f.content)
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  return (
    <div className="page">
      <Link to="/teacher/tests" className="back-link">{t('teacherTests.results.back')}</Link>
      {status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={26} width="30%" /><br /><Skeleton height={160} /></Card>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && (
        <>
          <header className="teacher-head">
            <div>
              <h1>{data.test.title}</h1>
              <p className="muted"><Badge>{t(`teacherTests.status.${data.test.status}`)}</Badge> · {t(`teacherTests.release.${data.test.resultsRelease}`)}</p>
            </div>
            <div className="results-actions">
              <Button iconStart={<Unlock size={16} aria-hidden="true" />} onClick={() => act(() => releaseResults(testId), 'teacherTests.results.releasedToast')}>{t('teacherTests.results.releaseAll')}</Button>
              {anyMarking && <Button iconStart={<RotateCcw size={16} aria-hidden="true" />} onClick={() => act(() => retryMarking(testId), 'teacherTests.results.retryToast')}>{t('teacherTests.results.retryMarking')}</Button>}
              <Button iconStart={<Download size={16} aria-hidden="true" />} onClick={exportCsv}>{t('teacherTests.list.export')}</Button>
            </div>
          </header>

          <dl className="stat-row">
            <Stat label={t('teacherTests.results.average')} value={data.summary.average == null ? '—' : formatPercent(data.summary.average)} />
            <Stat label={t('teacherTests.results.highest')} value={data.summary.highest == null ? '—' : formatPercent(data.summary.highest)} />
            <Stat label={t('teacherTests.results.lowest')} value={data.summary.lowest == null ? '—' : formatPercent(data.summary.lowest)} />
            <Stat label={t('teacherTests.results.passRate')} value={data.summary.passRate == null ? '—' : `${formatNumber(data.summary.passRate)}%`} />
            <Stat label={t('teacherTests.results.submittedCount')} value={`${formatNumber(data.summary.submitted)} / ${formatNumber(data.summary.assigned)}`} />
          </dl>

          <Card padding="md">
            <h2>{t('teacherTests.results.distribution')}</h2>
            {data.summary.count === 0 ? <p className="muted">{t('teacherTests.results.noMarked')}</p> : <ScoreChart distribution={data.summary.distribution} passPercentage={data.test.passPercentage} />}
          </Card>

          <Card padding="none" className="table-card">
            <div className="table-scroll">
              <table className="student-table">
                <thead>
                  <tr>
                    <th scope="col">{t('teacherTests.results.student')}</th>
                    <th scope="col">{t('teacherTests.results.status')}</th>
                    <th scope="col">{t('teacherTests.results.score')}</th>
                    <th scope="col">{t('teacherTests.results.submitted')}</th>
                    <th scope="col">{t('teacherTests.results.timeTaken')}</th>
                    <th scope="col">{t('teacherTests.results.focusLost')}</th>
                    <th scope="col">{t('teacherTests.results.released')}</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => (
                    <tr key={s.student}>
                      <th scope="row">
                        {s.attempt ? (
                          <button type="button" className="student-link" onClick={() => setOpen(s.attempt)}><Avatar name={s.fullName} size={32} /><span>{s.fullName}</span></button>
                        ) : (
                          <span className="student-link"><Avatar name={s.fullName} size={32} /><span>{s.fullName}</span></span>
                        )}
                      </th>
                      <td><StatusBadge s={s} /></td>
                      <td>{s.attempt ? <bdi dir="ltr">{`${formatNumber(s.totalScore)} / ${formatNumber(s.maxScore)} (${formatPercent(s.percentage)})`}</bdi> : '—'}{s.passed === true && ' ✓'}{s.passed === false && ' ✗'}</td>
                      <td>{s.submittedAt ? formatDateTime(s.submittedAt) : '—'}</td>
                      <td>{minutes(s.timeTakenSeconds)} {s.timeTakenSeconds != null && t('teacherTests.results.minShort')}</td>
                      <td>{s.attempt ? formatNumber(s.focusLostCount) : '—'}</td>
                      <td>{s.attempt ? (s.released ? t('common.yes') : t('common.no')) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
      {open && <AttemptDrawer attempt={open} testId={testId} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  )
}

function Stat({ label, value }) {
  return <div className="stat-box"><dt>{label}</dt><dd><bdi dir="ltr">{value}</bdi></dd></div>
}

const TONES = { Marked: 'success', Marking: 'warning', Submitted: 'primary', 'Auto-submitted': 'primary', 'In progress': 'warning', Missed: 'danger', 'Not started': 'neutral' }
function StatusBadge({ s }) {
  const { t } = useTranslation()
  const key = { Marked: 'marked', Marking: 'marking', Submitted: 'submitted', 'Auto-submitted': 'autoSubmitted', 'In progress': 'inProgress', Missed: 'missed', 'Not started': 'notStarted' }[s.status]
  return <Badge tone={TONES[s.status]}>{t(`teacherTests.results.state.${key}`)}{s.autoSubmitted ? ' ⏱' : ''}</Badge>
}
