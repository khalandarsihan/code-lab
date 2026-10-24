import { useTranslation } from 'react-i18next'
import { useId, useRef } from 'react'
import { X } from 'lucide-react'
import { useDialog } from '../hooks/useDialog.js'
import { cx } from './cx.js'

/** An accessible dialog (focus moves in and stays, Esc closes, focus goes back). variant: dialog | drawer (slides in from the end edge). */
export default function Modal({ title, onClose, variant = 'dialog', wide = false, children, footer }) {
  const { t } = useTranslation()
  const ref = useRef(null)
  const titleId = useId()
  useDialog(ref, onClose)
  return (
    <div className={cx('ds-overlay', variant === 'drawer' && 'is-drawer')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={cx('ds-modal', `ds-modal-${variant}`, wide && 'is-wide')} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="ds-modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="ds-icon-button" onClick={onClose} aria-label={t('common.close')}><X size={20} aria-hidden="true" /></button>
        </header>
        <div className="ds-modal-body">{children}</div>
        {footer && <footer className="ds-modal-foot">{footer}</footer>}
      </div>
    </div>
  )
}
