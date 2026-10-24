import { useTranslation } from 'react-i18next'
import { CheckCircle2, CircleDashed } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDuration, timeAgo } from '../courses/format.js'
import Badge from '../ui/Badge.jsx'

/** The last attempts, newest first: lesson, task, passed or not, score, time spent and when. */
export default function RecentResults({ results }) {
  const { t } = useTranslation()
  return (
    <ul className="results-list">
      {results.map((r, i) => (
        <li key={`${r.attemptedOn}-${i}`}>
          <Link to={`/course/${r.courseSlug}/lesson/${r.lessonId}`} className="result-row">
            {r.passed ? <CheckCircle2 size={22} className="result-icon is-pass" aria-hidden="true" /> : <CircleDashed size={22} className="result-icon" aria-hidden="true" />}
            <span className="result-main">
              <span className="result-title">{r.lessonTitle}</span>
              <span className="result-sub">{t('home.taskNumber', { number: r.taskNumber || '?' })} · {r.courseTitle} · {timeAgo(r.attemptedOn, new Date(), t)}</span>
            </span>
            <span className="result-side">
              <Badge tone={r.passed ? 'success' : 'warning'}>{r.passed ? t('home.passed') : t('home.notYet')} · <bdi>{r.score}%</bdi></Badge>
              <span className="result-time">{formatDuration(r.timeSpentSeconds, t)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
