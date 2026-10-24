import { useTranslation } from 'react-i18next'
import { useRef } from 'react'
import { useDialog } from '../hooks/useDialog.js'

/** Small accessible confirm box (instead of window.confirm). */
export default function ConfirmDialog({ title, message, confirmLabel, cancelLabel, onConfirm, onCancel }) {
  const { t } = useTranslation()
  const boxRef = useRef(null)
  useDialog(boxRef, onCancel)

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div ref={boxRef} className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-msg">
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-msg">{message}</p>
        <div className="dialog-actions">
          <button data-autofocus className="btn" onClick={onCancel}>{cancelLabel ?? t('common.cancel')}</button>
          <button className="btn btn-primary" onClick={onConfirm}>{confirmLabel ?? t('common.yes')}</button>
        </div>
      </div>
    </div>
  )
}
