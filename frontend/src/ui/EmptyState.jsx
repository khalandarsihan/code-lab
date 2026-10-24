import { cx } from './cx.js'

/** "Nothing here yet", with a friendly picture (an icon), a sentence and, usually, one next step. */
export default function EmptyState({ icon, title, children, action, compact = false, className }) {
  return (
    <div className={cx('ds-empty', compact && 'is-compact', className)}>
      {icon && <div className="ds-empty-icon" aria-hidden="true">{icon}</div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}
