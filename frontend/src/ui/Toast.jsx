import { useTranslation } from 'react-i18next'
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

const ToastContext = createContext(null)
const ICONS = { success: CheckCircle2, error: AlertCircle, info: Info }

/** Short messages that fade away on their own ("Signed out"). Errors stay longer. */
export function ToastProvider({ children }) {
  const { t } = useTranslation()
  const [toasts, setToasts] = useState([])
  const id = useRef(0)
  const dismiss = useCallback((key) => setToasts((all) => all.filter((t) => t.key !== key)), [])
  const show = useCallback(
    (message, tone = 'info') => {
      const key = ++id.current
      setToasts((all) => [...all, { key, message, tone }])
      setTimeout(() => dismiss(key), tone === 'error' ? 8000 : 4500)
    },
    [dismiss],
  )
  const api = useMemo(() => ({ show, success: (m) => show(m, 'success'), error: (m) => show(m, 'error'), info: (m) => show(m, 'info') }), [show])
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="ds-toasts" role="region" aria-label={t('common.notifications')} aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICONS[t.tone]
          return (
            <div key={t.key} className={`ds-toast ds-toast-${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
              <Icon size={18} aria-hidden="true" />
              <span>{t.message}</span>
              <button type="button" className="ds-icon-button" aria-label={t('common.dismiss')} onClick={() => dismiss(t.key)}><X size={16} aria-hidden="true" /></button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext) ?? { show() {}, success() {}, error() {}, info() {} }
}
