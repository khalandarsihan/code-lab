import { ArrowLeft, Settings2 } from 'lucide-react'
import { memo, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { getClassHeatmap, getHeatmapCell } from '../adapters/heatmapAdapter.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatDateTime, formatNumber } from '../i18n/format.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Modal from '../ui/Modal.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import CodeView from './CodeView.jsx'
import { lessonGroups, splitSeconds, STATE_META, STATE_ORDER, visibleColumns, visibleRows } from './heatmapLogic.js'
import '../pages/pages.css'
import './teacher.css'
import './tests-teacher.css'

/** /teacher/class/:classId/heatmap - students x tasks of one course, from one aggregated call. */
export default function HeatmapPage() {
  const { classId } = useParams()
  const { t } = useTranslation()
  usePageTitle(t('heatmap.title'))
  const [course, setCourse] = useState(undefined)
  const [thresholds, setThresholds] = useState({}) // applied thresholds: { stuckAttempts, stuckTimeMultiple }
  const { status, data, error, reload } = useAsync(() => getClassHeatmap(classId, { course, ...thresholds }), [classId, course, thresholds.stuckAttempts, thresholds.stuckTimeMultiple])
  const [open, setOpen] = useState(null) // { student, task }

  return (
    <div className="page heatmap-page">
      <Link to="/teacher" className="back-link"><ArrowLeft size={16} aria-hidden="true" className="ds-icon-flip" /> {t('heatmap.back')}</Link>
      {status === 'loading' && !data && <Card padding="md" aria-busy="true"><Skeleton height={26} width="30%" /><br /><Skeleton height={240} /></Card>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {data && <Heatmap data={data} loading={status === 'loading'} onCourse={setCourse} onThresholds={setThresholds} onOpen={setOpen} />}
      {open && <CellDrawer load={() => getHeatmapCell(classId, open.student.user, open.task.lesson, open.task.taskId)} student={open.student} task={open.task} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Heatmap({ data, loading, onCourse, onThresholds, onOpen }) {
  const { t } = useTranslation()
  const [lesson, setLesson] = useState('')
  const [onlyStuck, setOnlyStuck] = useState(false)
  const [sort, setSort] = useState('name')
  const [attempts, setAttempts] = useState(String(data.thresholds.stuckAttempts))
  const [multiple, setMultiple] = useState(String(data.thresholds.stuckTimeMultiple))
  const [thresholdError, setThresholdError] = useState(null)

  const lessons = useMemo(() => lessonGroups(visibleColumns(data.tasks, '')), [data.tasks])
  const columns = useMemo(() => visibleColumns(data.tasks, lesson), [data.tasks, lesson])
  const groups = useMemo(() => lessonGroups(columns), [columns])
  const rows = useMemo(() => visibleRows(data.students, columns, { onlyStuck, sort }), [data.students, columns, onlyStuck, sort])
  const open = useCallback((student, task) => onOpen({ student, task }), [onOpen])
  const s = data.summary

  const applyThresholds = (e) => {
    e.preventDefault()
    const a = Number(attempts)
    const m = Number(multiple)
    if (!Number.isInteger(a) || a < 2 || a > 50) return setThresholdError(t('heatmap.errAttempts'))
    if (!(m === 0 || (m >= 1.5 && m <= 20))) return setThresholdError(t('heatmap.errMultiple'))
    setThresholdError(null)
    onThresholds({ stuckAttempts: a, stuckTimeMultiple: m })
  }

  return (
    <>
      <header className="teacher-head">
        <div>
          <h1>{t('heatmap.heading', { title: data.class.title })}</h1>
          <p className="muted">{t('heatmap.intro')}</p>
        </div>
      </header>

      <section className="stat-row" aria-label={t('heatmap.summary')}>
        <div className="stat-box"><dt>{t('heatmap.classCompletion')}</dt><dd>{formatNumber(s.classCompletionPercent)}%</dd></div>
        <div className="stat-box">
          <dt>{t('heatmap.mostMissed')}</dt>
          <dd className="stat-text">{s.mostMissedTask ? `${s.mostMissedTask.lessonTitle} · ${t('heatmap.taskN', { number: formatNumber(s.mostMissedTask.number) })}` : '—'}</dd>
          {s.mostMissedTask && <span className="muted">{t('heatmap.notPassed', { count: s.mostMissedTask.studentsStuckOrTrying })}</span>}
        </div>
        <div className="stat-box">
          <dt>{t('heatmap.needHelp')}</dt>
          <dd>{formatNumber(s.studentsNeedingHelp.length)}</dd>
          {s.studentsNeedingHelp.length > 0 && <span className="muted">{s.studentsNeedingHelp.slice(0, 3).map((x) => x.fullName).join(', ')}{s.studentsNeedingHelp.length > 3 ? '…' : ''}</span>}
        </div>
      </section>

      <Card padding="md" className="heatmap-controls">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="hm-course">{t('heatmap.course')}</label>
            <select id="hm-course" value={data.course ?? ''} onChange={(e) => { setLesson(''); onCourse(e.target.value) }}>
              {data.courses.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="hm-lesson">{t('heatmap.lesson')}</label>
            <select id="hm-lesson" value={lesson} onChange={(e) => setLesson(e.target.value)}>
              <option value="">{t('heatmap.allLessons')}</option>
              {lessons.map((l) => <option key={l.lesson} value={l.lesson}>{l.title}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="hm-sort">{t('heatmap.sortBy')}</label>
            <select id="hm-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="name">{t('heatmap.sortName')}</option>
              <option value="completion">{t('heatmap.sortCompletion')}</option>
              <option value="stuck">{t('heatmap.sortStuck')}</option>
            </select>
          </div>
          <label className="check-row hm-only-stuck"><input type="checkbox" checked={onlyStuck} onChange={(e) => setOnlyStuck(e.target.checked)} /><span>{t('heatmap.onlyStuck')}</span></label>
        </div>
        <details className="hm-thresholds">
          <summary><Settings2 size={16} aria-hidden="true" /> {t('heatmap.thresholds')}</summary>
          <form onSubmit={applyThresholds} className="form-grid">
            <div className="field">
              <label htmlFor="hm-attempts">{t('heatmap.stuckAttempts')}</label>
              <input id="hm-attempts" type="number" min={2} max={50} value={attempts} onChange={(e) => setAttempts(e.target.value)} />
              <span className="field-help">{t('heatmap.stuckAttemptsHelp')}</span>
            </div>
            <div className="field">
              <label htmlFor="hm-multiple">{t('heatmap.stuckMultiple')}</label>
              <input id="hm-multiple" type="number" min={0} max={20} step={0.5} value={multiple} onChange={(e) => setMultiple(e.target.value)} />
              <span className="field-help">{t('heatmap.stuckMultipleHelp')}</span>
            </div>
            <div className="field"><span className="field-label">&nbsp;</span><Button type="submit" variant="primary" loading={loading}>{t('heatmap.apply')}</Button></div>
          </form>
          {thresholdError && <Alert tone="error">{thresholdError}</Alert>}
        </details>
      </Card>

      <ul className="hm-legend" aria-label={t('heatmap.legend')}>
        {STATE_ORDER.map((st) => (
          <li key={st}><span className={`hm-key hm-${st}`} aria-hidden="true">{STATE_META[st].glyph}</span> {t(STATE_META[st].labelKey)}</li>
        ))}
      </ul>

      {data.students.length === 0 && <Card><EmptyState title={t('heatmap.noStudents')} /></Card>}
      {data.students.length > 0 && data.tasks.length === 0 && <Card><EmptyState title={t('heatmap.noTasks')} /></Card>}
      {data.students.length > 0 && data.tasks.length > 0 && rows.length === 0 && <Card><EmptyState compact title={t('heatmap.noStuck')} /></Card>}
      {rows.length > 0 && (
        <div className={`hm-scroll${loading ? ' is-loading' : ''}`} tabIndex={0} role="region" aria-label={t('heatmap.gridLabel')}>
          <table className="hm-table">
            <thead>
              <tr>
                <th scope="col" rowSpan={2} className="hm-corner">{t('heatmap.student')}</th>
                {groups.map((g) => <th key={g.lesson} scope="colgroup" colSpan={g.span} className="hm-lesson" title={g.title}>{g.title}</th>)}
              </tr>
              <tr>
                {columns.map((c) => <th key={`${c.lesson}/${c.taskId}`} scope="col" className="hm-task" title={`${c.lessonTitle} · ${t('heatmap.taskN', { number: c.number })}`}>{formatNumber(c.number)}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((student) => <HeatRow key={student.user} student={student} columns={columns} onOpen={open} />)}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/** One student's row. Memoised: changing the filter or sort re-renders only the rows whose props changed. */
const HeatRow = memo(function HeatRow({ student, columns, onOpen }) {
  const { t } = useTranslation()
  return (
    <tr>
      <th scope="row" className="hm-name">
        <span>{student.fullName}</span>
        <span className="hm-pct">{formatNumber(student.completionPercent)}%</span>
      </th>
      {columns.map((c) => {
        const [state, attempts] = student.cells[c.index]
        const meta = STATE_META[state]
        return (
          <td key={`${c.lesson}/${c.taskId}`} className="hm-td">
            <button
              type="button"
              className={`hm-cell hm-${state}`}
              aria-label={t('heatmap.cellLabel', { student: student.fullName, lesson: c.lessonTitle, number: c.number, state: t(meta.labelKey), count: attempts })}
              onClick={() => onOpen(student, c)}
            >
              <span aria-hidden="true">{meta.glyph}</span>
            </button>
          </td>
        )
      })}
    </tr>
  )
})

/** One cell in detail. `load` fetches it (a class heatmap and the institute's per-student heatmap each have their own call). */
export function CellDrawer({ load, student, task, onClose }) {
  const { t } = useTranslation()
  const { status, data, error, reload } = useAsync(load, [student.user, task.lesson, task.taskId])
  const dur = (sec) => {
    const d = splitSeconds(sec)
    return d.hours ? t('heatmap.hm', { h: formatNumber(d.hours), m: formatNumber(d.minutes) }) : d.minutes ? t('heatmap.minutes', { count: d.minutes }) : t('heatmap.seconds', { count: d.seconds })
  }
  return (
    <Modal title={`${student.fullName} · ${task.lessonTitle} · ${t('heatmap.taskN', { number: formatNumber(task.number) })}`} variant="drawer" wide onClose={onClose}>
      {status === 'loading' && <div role="status" aria-busy="true"><Skeleton height={60} /><br /><Skeleton height={120} /></div>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && (
        <>
          <dl className="stat-row">
            <div className="stat-box"><dt>{t('heatmap.attempts')}</dt><dd>{formatNumber(data.attempts.length)}</dd></div>
            <div className="stat-box"><dt>{t('heatmap.timeSpent')}</dt><dd className="stat-text">{dur(data.timeSpentSeconds)}</dd></div>
            <div className="stat-box"><dt>{t('heatmap.hintsUsed')}</dt><dd>{formatNumber(data.hintsUsed)}</dd></div>
          </dl>
          {data.solutionViewed && <p><Badge tone="warning">{t('heatmap.solutionViewed')}</Badge></p>}
          {data.attempts.length === 0 ? <p className="muted">{t('heatmap.noAttempts')}</p> : (
            <>
              <h3>{t('heatmap.attemptsTitle')}</h3>
              <ol className="audit-list">
                {data.attempts.map((a) => (
                  <li key={a.attempt}>{formatDateTime(a.attemptedOn.replace(' ', 'T'))} — {a.passed ? t('heatmap.passed') : t('heatmap.notYet')} ({formatNumber(a.testsPassed)}/{formatNumber(a.testsTotal)}) · {dur(a.timeSpentSeconds)}</li>
                ))}
              </ol>
              <h3>{t('heatmap.latestCode')}</h3>
              <CodeView runtime={data.runtime} code={data.latestCode ?? ''} taskType={data.taskType} spec={data.spec} />
            </>
          )}
        </>
      )}
    </Modal>
  )
}
