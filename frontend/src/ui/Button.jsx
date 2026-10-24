import Spinner from './Spinner.jsx'
import { cx } from './cx.js'

/**
 * variant: primary | secondary | ghost | danger     size: sm | md | lg
 * `as` lets a button look like a link target: <Button as={Link} to="/home">. `loading` disables it and shows a spinner.
 */
export default function Button({
  as: Tag = 'button',
  variant = 'secondary',
  size = 'md',
  loading = false,
  iconStart,
  iconEnd,
  block = false,
  className,
  children,
  disabled,
  ...rest
}) {
  const isButton = Tag === 'button'
  const extra = isButton ? { type: rest.type ?? 'button', disabled: disabled || loading } : { 'aria-disabled': disabled || loading || undefined }
  return (
    <Tag
      className={cx('ds-btn', `ds-btn-${variant}`, `ds-btn-${size}`, block && 'ds-btn-block', className)}
      aria-busy={loading || undefined}
      {...extra}
      {...rest}
    >
      {loading ? <Spinner size={16} /> : iconStart}
      {children}
      {!loading && iconEnd}
    </Tag>
  )
}
