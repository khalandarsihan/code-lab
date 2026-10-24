import { cx } from './cx.js'

/** A thin bar. Needs an accessible `label` ("Tasks completed"). */
export default function ProgressBar({ value, max = 100, label, className, size = 'md' }) {
  const v = Math.max(0, Math.min(max, value ?? 0))
  return (
    <div className={cx('ds-bar', `ds-bar-${size}`, className)} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={v}>
      <span style={{ inlineSize: `${max ? (v / max) * 100 : 0}%` }} />
    </div>
  )
}
