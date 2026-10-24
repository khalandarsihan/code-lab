import { cx } from './cx.js'

/** A small rotating ring. Decorative: put the words ("Loading…") next to it or in an aria-live region. */
export default function Spinner({ size = 18, className }) {
  return <span className={cx('ds-spinner', className)} style={{ '--size': `${size}px` }} aria-hidden="true" />
}
