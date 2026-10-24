import { useRef } from 'react'
import { useDialog } from '../hooks/useDialog.js'

/** Small accessible confirm box (instead of window.confirm). */
export default function ConfirmDialog({ title, message, confirmLabel = 'Yes', cancelLabel = 'Cancel', onConfirm, onCancel }) {
  const boxRef = useRef(null)
  useDialog(boxRef, onCancel)

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div ref={boxRef} className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-msg">
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-msg">{message}</p>
        <div className="dialog-actions">
          <button data-autofocus className="btn" onClick={onCancel}>{cancelLabel}</button>
          <button className="btn btn-primary" onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}
