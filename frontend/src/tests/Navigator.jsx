import { Check, Flag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isAnswered } from '../assessment/answers.js'
import { formatNumber } from '../i18n/format.js'

/** The question navigator. Answered / flagged / unanswered are told apart by an icon and a word, not only by colour. */
export default function Navigator({ items, values, flags, current, onGo }) {
  const { t } = useTranslation()
  return (
    <nav className="test-nav" aria-label={t('tests.nav.title')}>
      <h2 className="test-nav-title">{t('tests.nav.title')}</h2>
      <ol className="test-nav-grid">
        {items.map((item, i) => {
          const answered = isAnswered(item, values[item.id])
          const flagged = flags.has(item.id)
          const state = [answered ? t('tests.nav.answered') : t('tests.nav.unanswered'), flagged && t('tests.nav.flagged')].filter(Boolean).join(', ')
          return (
            <li key={item.id}>
              <button
                type="button"
                className={`test-nav-btn${answered ? ' is-answered' : ''}${flagged ? ' is-flagged' : ''}${i === current ? ' is-current' : ''}`}
                aria-current={i === current ? 'step' : undefined}
                aria-label={t('tests.nav.item', { number: formatNumber(item.sequence), state })}
                onClick={() => onGo(i)}
              >
                <span className="test-nav-number">{formatNumber(item.sequence)}</span>
                <span className="test-nav-marks" aria-hidden="true">
                  {answered && <Check size={12} />}
                  {flagged && <Flag size={12} />}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      <ul className="test-nav-legend">
        <li><span className="test-nav-key is-answered"><Check size={10} aria-hidden="true" /></span> {t('tests.nav.answered')}</li>
        <li><span className="test-nav-key is-flagged"><Flag size={10} aria-hidden="true" /></span> {t('tests.nav.flagged')}</li>
        <li><span className="test-nav-key" /> {t('tests.nav.unanswered')}</li>
      </ul>
    </nav>
  )
}
