import { initials } from '../courses/format.js'
import { cx } from './cx.js'

const TINTS = ['blue', 'indigo', 'purple', 'pink', 'orange', 'amber', 'green', 'teal']
const tintFor = (name) => TINTS[[...(name ?? '')].reduce((n, ch) => n + ch.charCodeAt(0), 0) % TINTS.length]

/** The person's picture, or their initials on a colour that is the same every time for that name. */
export default function Avatar({ name, src, size = 36, className }) {
  return (
    <span className={cx('ds-avatar', className)} data-accent={tintFor(name)} style={{ inlineSize: size, blockSize: size, fontSize: size * 0.38 }}>
      {src ? <img src={src} alt="" /> : <span aria-hidden="true">{initials(name)}</span>}
    </span>
  )
}
