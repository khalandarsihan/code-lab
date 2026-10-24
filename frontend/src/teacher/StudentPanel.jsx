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

/** A read-only side panel for one student: recent attempts, progress by course, and (on request) a submitted solution. */
export default function StudentPanel({ cls, student, courses, onClose }) {
  const [tab, setTab] = useState('attempts')
  const [codeOf, setCodeOf] = useState(null)
  const { status, data, error, reload } = useAsync(() => getStudentAttempts(cls.name, student.user), [cls.name, student.user])

  return (
    <Modal title={student.fullName} variant="drawer" onClose={onClose}>
      <div className="student-head">
        <Avatar name={student.fullName} src={student.image} size={56} />
        <div>
          <p className="muted">{student.user}</p>
          <p><strong>{student.completionPercent}%</strong> of all tasks · {student.completedTasks} of {student.taskCount}</p>
        </div>
      </div>

      <Tabs id="student-tabs" label="Student details" value={tab} onChange={setTab} tabs={[{ id: 'attempts', label: 'Recent attempts' }, { id: 'courses', label: 'By course' }]} />

      {tab === 'attempts' && (
        <TabPanel id="student-tabs" tab="attempts">
          {status === 'loading' && <div role="status" aria-label="Loading attempts"><Skeleton height={48} /><br /><Skeleton height={48} /><br /><Skeleton height={48} /></div>}
          {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
          {status === 'ready' && (data.length === 0 ? (
            <EmptyState compact icon={<CircleDashed size={26} />} title="No attempts yet">{student.fullName} has not pressed Check on any task.</EmptyState>
          ) : (
            <ul className="attempt-list">
              {data.map((a) => (
                <li key={a.attempt} className="attempt-row">
                  {a.passed ? <CheckCircle2 size={20} className="result-icon is-pass" aria-hidden="true" /> : <CircleDashed size={20} className="result-icon" aria-hidden="true" />}
                  <div className="attempt-main">
                    <strong>{a.lessonTitle}</strong>
                    <span className="muted">Task {a.taskNumber || '?'} · {timeAgo(a.attemptedOn)} · {formatDuration(a.timeSpentSeconds)}</span>
                  </div>
                  <Badge tone={a.passed ? 'success' : 'warning'}>{a.passed ? 'Passed' : 'Not yet'} · {a.testsPassed}/{a.testsTotal}</Badge>
                  <Button size="sm" iconStart={<Code2 size={16} aria-hidden="true" />} onClick={() => setCodeOf(a)} aria-label={`View code: ${a.lessonTitle}, task ${a.taskNumber}`}>Code</Button>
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
                  <span className="muted">{p.completedTasks} of {c.taskCount} tasks · {p.percent}%</span>
                </li>
              )
            })}
          </ul>
        </TabPanel>
      )}

      {codeOf && <CodeModal attempt={codeOf} onClose={() => setCodeOf(null)} />}
    </Modal>
  )
}

function CodeModal({ attempt, onClose }) {
  const { status, data, error, reload } = useAsync(() => getAttemptCode(attempt.attempt), [attempt.attempt])
  return (
    <Modal title={`${attempt.lessonTitle} · task ${attempt.taskNumber || '?'}`} wide onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      <p className="muted">Submitted {timeAgo(attempt.attemptedOn)}. This is a read-only copy of what the student sent.</p>
      {status === 'loading' && <div role="status" aria-label="Loading code"><Skeleton height={120} /></div>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && <CodeView runtime={data.runtime} code={data.code} />}
    </Modal>
  )
}
