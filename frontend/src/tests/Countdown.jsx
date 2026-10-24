import { Clock } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { crossedMilestone, formatClock, urgency } from '../assessment/countdown.js'
import { formatNumber } from '../i18n/format.js'

/** The big countdown. `remainingMs` comes from the server clock. Colour is never the only signal: the icon, the word and the text change too. */
export default function Countdown({ remainingMs }) {
  const { t } = useTranslation()
  const level = urgency(remainingMs)
  const previous = useRef(null)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    const crossed = crossedMilestone(previous.current, remainingMs)
    previous.current = remainingMs
    if (crossed) setAnnouncement(t('tests.session.minutesLeft', { count: Math.round(crossed / 60000) }))
  }, [remainingMs, t])

  return (
    <div className={`countdown is-${level}`} data-level={level}>
      <Clock size={18} aria-hidden="true" />
      <span className="countdown-time" role="timer" aria-live="off" aria-label={t('tests.session.timeLeft')}>
        {formatClock(remainingMs).replace(/\d/g, (d) => formatNumber(Number(d), { useGrouping: false }))}
      </span>
      {level === 'warning' && <span className="countdown-word">{t('tests.session.fiveMinutes')}</span>}
      {level === 'urgent' && <span className="countdown-word">{t('tests.session.lastMinute')}</span>}
      <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
    </div>
  )
}
