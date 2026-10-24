import { CalendarClock, CheckCircle2, Clock, FileText, Hourglass, XCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { actionFor, liveState, toneOf } from '../assessment/states.js'
import { useNow } from '../hooks/useNow.js'
import { formatDateTime, formatPercent, formatRelative } from '../i18n/format.js'
import Badge from '../ui/Badge.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import Button from '../ui/Button.jsx'

const ICONS = { open: Clock, in_progress: Hourglass, opens_later: CalendarClock, submitted: FileText, result_available: CheckCircle2, missed: XCircle }

/** The "Upcoming tests" card on the student home: every test with its status, a live countdown and one button. */
export default function UpcomingTests({ tests }) {
  const { t } = useTranslation()
  const now = useNow(15_000)
  if (!tests.length) {
    return <EmptyState compact icon={<CalendarClock size={26} />} title={t('tests.upcoming.emptyTitle')}>{t('tests.upcoming.empty')}</EmptyState>
  }
  return (
    <ul className="test-list">
      {tests.map((test) => (
        <TestRow key={test.id} test={test} now={now} />
      ))}
    </ul>
  )
}

function TestRow({ test, now }) {
  const { t } = useTranslation()
  const state = liveState(test, now)
  const Icon = ICONS[state] ?? FileText
  const action = actionFor(test, state)
  const when =
    state === 'opens_later'
      ? t('tests.when.opens', { when: formatRelative(test.startMs, now) })
      : state === 'open'
        ? t('tests.when.closes', { when: formatRelative(test.endMs, now) })
        : state === 'in_progress'
          ? t('tests.when.timeLeft', { when: formatRelative(test.deadlineMs ?? test.endMs, now) })
          : state === 'result_available' && test.result
            ? t('tests.when.score', { score: formatPercent(test.result.percentage) })
            : t('tests.when.closed', { when: formatDateTime(test.endMs) })
  return (
    <li className="test-row">
      <Icon size={22} className="test-row-icon" aria-hidden="true" />
      <div className="test-row-main">
        <Link to={actionFor(test, state).to} className="test-row-title">{test.title}</Link>
        <span className="test-row-sub">{test.courseTitle ? `${test.courseTitle} · ` : ''}{when}</span>
      </div>
      <div className="test-row-side">
        <Badge tone={toneOf(state)}>{t(`tests.state.${state}`)}</Badge>
        {(action.kind === 'start' || action.kind === 'resume' || action.kind === 'result') && (
          <Button as={Link} to={action.to} variant={action.kind === 'result' ? 'secondary' : 'primary'} size="sm">
            {t(`tests.action.${action.kind}`)}
          </Button>
        )}
      </div>
    </li>
  )
}
