import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import './rewards.css'

/** Stars out of three ("2 of 3 stars" for a screen reader). `animate` lights them one after the other. */
export default function StarRow({ value = 0, max = 3, size = 18, animate = false }) {
  const { t } = useTranslation()
  return (
    <span className="rw-stars" role="img" aria-label={t('rewards.starsOf', { count: value, max })}>
      {Array.from({ length: max }, (_, i) => (
        <Star
          key={i}
          size={size}
          aria-hidden="true"
          className={`rw-star ${i < value ? 'is-on' : 'is-off'}${animate && i < value ? ' ds-star-in' : ''}`}
          style={{ '--i': i }}
        />
      ))}
    </span>
  )
}
