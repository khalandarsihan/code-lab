import { Braces } from 'lucide-react'
import { cx } from './cx.js'

/** The Code Lab mark. `compact` hides the name (small screens). */
export default function Logo({ compact = false, inverse = false, className }) {
  return (
    <span className={cx('ds-logo', inverse && 'is-inverse', className)}>
      <span className="ds-logo-mark" aria-hidden="true">
        <Braces size={20} strokeWidth={2.4} />
      </span>
      <span className={cx('ds-logo-name', compact && 'ds-sr-only')}>Code Lab</span>
    </span>
  )
}
