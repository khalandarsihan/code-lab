import { cx } from './cx.js'

/** A grey placeholder while data loads. Size it with width/height (any CSS length). */
export default function Skeleton({ width = '100%', height = 16, radius, className, style }) {
  return <span className={cx('ds-skeleton', className)} style={{ inlineSize: width, blockSize: height, borderRadius: radius, ...style }} aria-hidden="true" />
}
