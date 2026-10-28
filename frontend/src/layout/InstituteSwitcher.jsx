import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Building2, Check, ChevronDown } from 'lucide-react'
import { useAuth } from '../auth/AuthContext.jsx'
import { useToast } from '../ui/Toast.jsx'

const ROLE_KEYS = { 'Institute Admin': 'instituteAdmin', Teacher: 'teacher', Student: 'student', 'Certificate Manager': 'certificateManager' }

/** The roles held in one institute, in words ("Teacher, Student"). */
export function rolesText(t, roles = []) {
  return roles.map((r) => t(`institute.role.${ROLE_KEYS[r] ?? 'student'}`, { defaultValue: r })).join(', ')
}

/**
 * Shows which institute the person is working in and the role they have there. With one membership it is only a label; with
 * several it is a menu. Switching is a call to the server (which checks the membership); the app then reloads for the new institute.
 * variant 'menu' is the same thing as a section of the user menu: on narrow screens the top bar has no room for it.
 */
export default function InstituteSwitcher({ variant = 'bar' }) {
  const { t } = useTranslation()
  const { session, switchInstitute } = useAuth()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const root = useRef(null)
  const button = useRef(null)
  const institutes = session.institutes ?? []
  const current = institutes.find((i) => i.active) ?? (session.institute ? { institute: session.institute.name, title: session.institute.title, roles: [] } : null)

  useEffect(() => {
    if (!open) return
    const items = () => [...root.current.querySelectorAll('[role="menuitemradio"]')]
    items().find((el) => el.getAttribute('aria-checked') === 'true')?.focus()
    const onDown = (e) => !root.current?.contains(e.target) && setOpen(false)
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const list = items()
        const i = list.indexOf(document.activeElement)
        list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus()
      } else if (e.key === 'Tab') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (session.local || !current) return null

  async function choose(institute) {
    if (institute === current.institute) return setOpen(false)
    setBusy(true)
    try {
      await switchInstitute(institute)
    } catch (e) {
      setBusy(false)
      setOpen(false)
      toast.error(e?.message || t('institute.switchFailed'))
    }
  }

  if (variant === 'menu') {
    return (
      <div className="institute-in-menu" role="group" aria-label={t('institute.workingIn', { title: current.title })}>
        <p className="institute-menu-head">
          <Building2 size={16} aria-hidden="true" />
          <span className="institute-title">{current.title}</span>
          {current.roles.length > 0 && <span className="institute-role">{rolesText(t, current.roles)}</span>}
        </p>
        {institutes.length > 1 &&
          institutes.map((i) => (
            <button key={i.institute} type="button" role="menuitemradio" aria-checked={i.institute === current.institute} disabled={busy} data-testid={`institute-menu-option-${i.institute}`} onClick={() => choose(i.institute)}>
              <span className="institute-option-text">
                <span className="institute-title">{i.title}</span>
                <span className="institute-role">{rolesText(t, i.roles)}</span>
              </span>
              {i.institute === current.institute && <Check size={16} aria-hidden="true" />}
            </button>
          ))}
      </div>
    )
  }

  const label = (
    <>
      <Building2 size={16} aria-hidden="true" />
      <span className="institute-title">{current.title}</span>
      {current.roles.length > 0 && <span className="institute-role">{rolesText(t, current.roles)}</span>}
    </>
  )
  if (institutes.length < 2) {
    return (
      <p className="institute-chip" data-testid="institute-chip" aria-label={t('institute.workingIn', { title: current.title })}>
        {label}
      </p>
    )
  }

  return (
    <div className="institute-switcher" ref={root}>
      <button ref={button} type="button" className="institute-chip institute-button" data-testid="institute-switcher" aria-haspopup="menu" aria-expanded={open} disabled={busy} onClick={() => setOpen((o) => !o)}>
        {label}
        <span className="ds-sr-only">{t('institute.switch')}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="institute-list" role="menu" aria-label={t('institute.switch')}>
          {institutes.map((i) => (
            <button key={i.institute} type="button" role="menuitemradio" aria-checked={i.institute === current.institute} data-testid={`institute-option-${i.institute}`} onClick={() => choose(i.institute)}>
              <span className="institute-option-text">
                <span className="institute-title">{i.title}</span>
                <span className="institute-role">{rolesText(t, i.roles)}</span>
              </span>
              {i.institute === current.institute && <Check size={16} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
