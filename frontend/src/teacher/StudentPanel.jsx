import { useTranslation } from 'react-i18next'
import { CheckCircle2, CircleDashed, Code2 } from 'lucide-react'
import { useState } from 'react'
import { getAttemptCode, getStudentAttempts } from '../adapters/courseAdapter.js'
import { formatDuration, timeAgo } from '../courses/format.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import Avatar from '../ui/Avatar.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Modal from '../ui/Modal.jsx'
import ProgressBar from '../ui/ProgressBar.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import Tabs, { TabPanel } from '../ui/Tabs.jsx'
import CodeView from './CodeView.jsx'

/**
 * A read-only side panel for one student: recent attempts, progress by course, and (on request) a submitted solution.
 * A class page loads the attempts through the class; the institute-wide students view passes its own `loadAttempts`.
 */
export default function StudentPanel({ cls, student, courses, onClose, loadAttempts, heatmapView }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState('attempts')
  const [codeOf, setCodeOf] = useState(null)
  const { status, data, error, reload } = useAsync(() => (loadAttempts ? loadAttempts() : getStudentAttempts(cls.name, student.user)), [cls?.name, student.user])

  return (
    <Modal title={student.fullName} variant="drawer" onClose={onClose}>
      <div className="student-head">
        <Avatar name={student.fullName} src={student.image} size={56} />
        <div>
          <p className="muted">{student.user}</p>
          <p>{t('teacherHome.pctLine', { percent: student.completionPercent, done: student.completedTasks, total: student.taskCount })}</p>
        </div>
      </div>

      <Tabs id="student-tabs" label={t('teacherHome.studentDetails')} value={tab} onChange={setTab} tabs={[{ id: 'attempts', label: t('teacherHome.attemptsTab') }, { id: 'courses', label: t('teacherHome.coursesTab') }, ...(heatmapView ? [{ id: 'heatmap', label: t('instituteAdmin.students.heatmapTab') }] : [])]} />

      {tab === 'attempts' && (
        <TabPanel id="student-tabs" tab="attempts">
          {status === 'loading' && <div role="status" aria-label={t('teacherHome.loadingAttempts')}><Skeleton height={48} /><br /><Skeleton height={48} /><br /><Skeleton height={48} /></div>}
          {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
          {status === 'ready' && (data.length === 0 ? (
            <EmptyState compact icon={<CircleDashed size={26} />} title={t('teacherHome.noAttemptsTitle')}>{t('teacherHome.noAttempts', { name: student.fullName })}</EmptyState>
          ) : (
            <ul className="attempt-list">
              {data.map((a) => (
                <li key={a.attempt} className="attempt-row">
                  {a.passed ? <CheckCircle2 size={20} className="result-icon is-pass" aria-hidden="true" /> : <CircleDashed size={20} className="result-icon" aria-hidden="true" />}
                  <div className="attempt-main">
                    <strong>{a.lessonTitle}</strong>
                    <span className="muted">{t('teacherHome.taskN', { number: a.taskNumber || '?' })} · {timeAgo(a.attemptedOn, new Date(), t)} · {formatDuration(a.timeSpentSeconds, t)}</span>
                  </div>
                  <Badge tone={a.passed ? 'success' : 'warning'}>{a.passed ? t('teacherHome.passedBadge') : t('teacherHome.notYetBadge')} · {a.testsPassed}/{a.testsTotal}</Badge>
                  <Button size="sm" iconStart={<Code2 size={16} aria-hidden="true" />} onClick={() => setCodeOf(a)} aria-label={t('teacherHome.viewCode', { lesson: a.lessonTitle, number: a.taskNumber })}>{t('teacherHome.code')}</Button>
                </li>
              ))}
            </ul>
          ))}
        </TabPanel>
      )}

      {tab === 'courses' && (
        <TabPanel id="student-tabs" tab="courses">
          <ul className="course-bars">
            {courses.map((c) => {
              const p = student.courses[c.slug] ?? { completedTasks: 0, percent: 0 }
              return (
                <li key={c.slug} data-accent={c.accentColor}>
                  <span>{c.title}</span>
                  <ProgressBar value={p.percent} label={`${c.title}: ${p.percent}%`} />
                  <span className="muted">{t('teacherHome.courseLine', { done: p.completedTasks, total: c.taskCount, percent: p.percent })}</span>
                </li>
              )
            })}
          </ul>
        </TabPanel>
      )}

      {tab === 'heatmap' && heatmapView && <TabPanel id="student-tabs" tab="heatmap">{heatmapView}</TabPanel>}

      {codeOf && <CodeModal attempt={codeOf} onClose={() => setCodeOf(null)} />}
    </Modal>
  )
}

function CodeModal({ attempt, onClose }) {
  const { t } = useTranslation()
  const { status, data, error, reload } = useAsync(() => getAttemptCode(attempt.attempt), [attempt.attempt])
  return (
    <Modal title={t('teacherHome.codeTitle', { lesson: attempt.lessonTitle, number: attempt.taskNumber || '?' })} wide onClose={onClose} footer={<Button onClick={onClose}>{t('common.close')}</Button>}>
      <p className="muted">{t('teacherHome.submittedAgo', { when: timeAgo(attempt.attemptedOn, new Date(), t) })}</p>
      {status === 'loading' && <div role="status" aria-label={t('teacherHome.loadingCode')}><Skeleton height={120} /></div>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && <CodeView runtime={data.runtime} code={data.code} taskType={data.taskType} spec={data.spec} />}
    </Modal>
  )
}
