import { cx } from './cx.js'

/** tone: neutral | primary | success | warning | danger | accent (uses the surrounding data-accent colour) */
export default function Badge({ tone = 'neutral', icon, className, children }) {
  return (
    <span className={cx('ds-badge', `ds-badge-${tone}`, className)}>
      {icon}
      {children}
    </span>
  )
}
