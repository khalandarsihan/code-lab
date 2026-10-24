import { cx } from './cx.js'

/** A white panel. `as` picks the element (section, article, li, a...). `accent` tints the top edge with a course colour. */
export default function Card({ as: Tag = 'div', accent, interactive = false, padding = 'md', className, children, ...rest }) {
  return (
    <Tag className={cx('ds-card', `ds-card-pad-${padding}`, interactive && 'is-interactive', className)} data-accent={accent} {...rest}>
      {children}
    </Tag>
  )
}
