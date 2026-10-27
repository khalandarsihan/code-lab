import { Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getTaskStat } from '../adapters/taskAdapter.js'
import { METRICS, TIERS } from './checkers/challenge.js'

const unitOf = (type, metric) => METRICS[type]?.[metric] ?? ''

/** Three stars, filled for the ones earned. The count is also said in words (colour and shape are not the only signal). */
export function Stars({ count, size = 22 }) {
  const { t } = useTranslation()
  return (
    <span className="ch-stars" role="img" aria-label={t('challenge.starsLabel', { count })}>
      {[0, 1, 2].map((i) => <Star key={i} size={size} aria-hidden="true" className={i < count ? 'is-earned' : 'is-empty'} fill={i < count ? 'currentColor' : 'none'} />)}
    </span>
  )
}

/**
 * What a challenge asks and how the last check went: the measure and which way is better; after a check the score, the stars
 * and (once every goal is met) the Bronze, Silver and Gold marks to aim for. `feedback` is the `details` of the last check.
 */
export default function ChallengePanel({ spec, type, feedback }) {
  const { t } = useTranslation()
  if (!spec.challenge) return null
  const { metric, better } = spec.challenge
  const unit = unitOf(type, metric)
  const c = feedback?.challenge
  const metricName = t(`challenge.metric.${metric}`, { defaultValue: metric })
  const unitText = unit ? t(`challenge.unit.${unit}`, { defaultValue: unit }) : ''
  const next = c?.tiers && c.stars < 3 ? TIERS[c.stars] : null
  return (
    <section className="ch-panel" aria-label={t('challenge.title')}>
      <h3>{t('challenge.title')}</h3>
      <p className="ch-measure">{t('challenge.measure', { metric: metricName })} {t(better === 'higher' ? 'challenge.betterHigher' : 'challenge.betterLower')}</p>
      {c && (
        <>
          <p className="ch-score">
            <span>{t('challenge.score', { value: c.value, unit: unitText })}</span>
            <Stars count={c.stars} />
          </p>
          {c.tiers ? (
            <ul className="ch-tiers" aria-label={t('challenge.tiersLabel')}>
              {TIERS.map((k, i) => (
                <li key={k} className={c.stars > i ? 'is-met' : ''}>
                  <span aria-hidden="true">{c.stars > i ? '✓' : '○'}</span> {t(`challenge.tier.${k}`)}: {c.tiers[k]} {unitText}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('challenge.locked')}</p>
          )}
          {next && <p className="ch-next">{t('challenge.next', { tier: t(`challenge.tier.${next}`), value: c.tiers[next], unit: unitText })}</p>}
          {c.tiers && c.stars === 3 && <p className="ch-next is-gold">{t('challenge.allGold')}</p>}
          {c.tiers && c.stars === 0 && <p className="ch-next">{t('challenge.missedBronze', { value: c.tiers.bronze, unit: unitText })}</p>}
        </>
      )}
    </section>
  )
}

/** How the student's best compares with the class: numbers only (a rank, a percentage and the class best), never a name. */
export function ClassStatPanel({ spec, type, lessonId, taskId, value, passed, saved = 0 }) {
  const { t } = useTranslation()
  const [stat, setStat] = useState(null)
  useEffect(() => {
    if (!spec.challenge || !lessonId || !taskId || !passed) return undefined
    let alive = true
    getTaskStat({ lesson: { id: lessonId }, task: { id: taskId }, value, challenge: spec.challenge }).then((s) => alive && setStat(s), () => {})
    return () => { alive = false }
  }, [spec.challenge, lessonId, taskId, passed, value, saved])
  if (!spec.challenge || !passed || !stat?.available) return null
  const unit = unitOf(type, spec.challenge.metric)
  const unitText = unit ? t(`challenge.unit.${unit}`, { defaultValue: unit }) : ''
  return (
    <section className="ch-panel ch-stat" aria-label={t('challenge.class.title')}>
      <h3>{t('challenge.class.title')}</h3>
      {stat.demo && <p className="muted">{t('challenge.class.demo')}</p>}
      {stat.hidden ? (
        <p>{t('challenge.class.hidden')}</p>
      ) : (
        <>
          {stat.mine != null && <p>{t('challenge.class.yours', { value: stat.mine, unit: unitText })}</p>}
          {stat.shown ? (
            <>
              <p>{t('challenge.class.rank', { rank: stat.rank, count: stat.outOf })}</p>
              <p>{t('challenge.class.best', { value: stat.best, unit: unitText })}</p>
              <p>{t('challenge.class.percentile', { percent: stat.percentile })}</p>
            </>
          ) : (
            <p>{stat.inClass ? t('challenge.class.keepGoing') : t('challenge.class.noClass')}</p>
          )}
          {stat.window && <p className="muted">{t('challenge.class.window')}</p>}
        </>
      )}
    </section>
  )
}
