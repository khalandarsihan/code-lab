import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getInstituteStudentCell, getInstituteStudentHeatmap } from '../adapters/rosterAdapter.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { formatNumber } from '../i18n/format.js'
import { CellDrawer } from '../teacher/HeatmapPage.jsx'
import { lessonGroups, STATE_META, STATE_ORDER, visibleColumns } from '../teacher/heatmapLogic.js'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import '../teacher/teacher.css'

/** One student's heatmap: the tasks of one course, grouped by lesson, one coloured cell each. A student taking several courses picks the course. */
export default function StudentHeatmap({ student }) {
  const { t } = useTranslation()
  const [course, setCourse] = useState(undefined)
  const [open, setOpen] = useState(null)
  const { status, data, error, reload } = useAsync(() => getInstituteStudentHeatmap(student.user, { course }), [student.user, course])
  const columns = useMemo(() => (data ? visibleColumns(data.tasks, '') : []), [data])
  const groups = useMemo(() => lessonGroups(columns), [columns])
  const row = data?.students?.[0]

  return (
    <div className="student-heatmap" data-testid="student-heatmap">
      {status === 'loading' && !data && <div role="status" aria-busy="true"><Skeleton height={26} width="40%" /><br /><Skeleton height={80} /></div>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {data && (
        <>
          {data.courses.length > 1 && (
            <div className="field">
              <label htmlFor="sh-course">{t('heatmap.course')}</label>
              <select id="sh-course" value={data.course ?? ''} onChange={(e) => setCourse(e.target.value)} data-testid="student-heatmap-course">
                {data.courses.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}
              </select>
            </div>
          )}
          {data.courses.length === 0 && <EmptyState compact title={t('instituteAdmin.students.noCourses')} />}
          {row && columns.length > 0 && (
            <>
              <p>{t('instituteAdmin.students.heatmapLine', { percent: formatNumber(row.completionPercent), done: formatNumber(row.completed), total: formatNumber(columns.length) })}</p>
              <ul className="hm-legend" aria-label={t('heatmap.legend')}>
                {STATE_ORDER.map((st) => <li key={st}><span className={`hm-key hm-${st}`} aria-hidden="true">{STATE_META[st].glyph}</span> {t(STATE_META[st].labelKey)}</li>)}
              </ul>
              <div className="hm-scroll" tabIndex={0} role="region" aria-label={t('heatmap.gridLabel')}>
                <table className="hm-table">
                  <thead>
                    <tr>{groups.map((g) => <th key={g.lesson} scope="colgroup" colSpan={g.span} className="hm-lesson" title={g.title}>{g.title}</th>)}</tr>
                    <tr>{columns.map((c) => <th key={`${c.lesson}/${c.taskId}`} scope="col" className="hm-task" title={`${c.lessonTitle} · ${t('heatmap.taskN', { number: c.number })}`}>{formatNumber(c.number)}</th>)}</tr>
                  </thead>
                  <tbody>
                    <tr>
                      {columns.map((c) => {
                        const [state, attempts] = row.cells[c.index]
                        const meta = STATE_META[state]
                        return (
                          <td key={`${c.lesson}/${c.taskId}`} className="hm-td">
                            <button type="button" className={`hm-cell hm-${state}`} onClick={() => setOpen(c)}
                              aria-label={t('heatmap.cellLabel', { student: student.fullName, lesson: c.lessonTitle, number: c.number, state: t(meta.labelKey), count: attempts })}>
                              <span aria-hidden="true">{meta.glyph}</span>
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
          {open && <CellDrawer load={() => getInstituteStudentCell(student.user, open.lesson, open.taskId)} student={student} task={open} onClose={() => setOpen(null)} />}
        </>
      )}
    </div>
  )
}
