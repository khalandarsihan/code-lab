import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { cx } from './cx.js'

const ICONS = { error: AlertCircle, success: CheckCircle2, info: Info }

/** tone: error | success | info. Errors are announced at once (role="alert"). */
export default function Alert({ tone = 'info', children, className }) {
  const Icon = ICONS[tone] ?? Info
  return (
    <div className={cx('ds-alert', `ds-alert-${tone}`, className)} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={20} aria-hidden="true" />
      <div>{children}</div>
    </div>
  )
}
