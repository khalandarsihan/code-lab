import { useId } from 'react'
import { cx } from './cx.js'

/** A labelled input. `error` is shown under it and announced; `end` is something inside the field's end edge (a show/hide button). */
export default function TextField({ label, error, hint, end, className, inputRef, ...input }) {
  const id = useId()
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined
  return (
    <div className={cx('ds-field', error && 'has-error', className)}>
      <label htmlFor={id} className="ds-field-label">{label}</label>
      <div className="ds-field-control">
        <input id={id} ref={inputRef} className="ds-input" aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
        {end && <div className="ds-field-end">{end}</div>}
      </div>
      {hint && !error && <p id={`${id}-hint`} className="ds-field-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="ds-field-error">{error}</p>}
    </div>
  )
}
