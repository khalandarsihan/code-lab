import { useTranslation } from 'react-i18next'
import LanguageSwitcher from '../i18n/LanguageSwitcher.jsx'
import AppearanceMenu from '../prefs/AppearanceMenu.jsx'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ExternalLink, LogOut, User } from 'lucide-react'
import { useAuth } from '../auth/AuthContext.jsx'
import { deskLink } from '../auth/deskLink.js'
import { firstName } from '../courses/format.js'
import { useToast } from '../ui/Toast.jsx'
import Avatar from '../ui/Avatar.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Modal from '../ui/Modal.jsx'
import InstituteSwitcher from './InstituteSwitcher.jsx'

/** The person's name with a small menu: profile and sign out (and the Frappe desk for admins). */
export default function UserMenu({ compact = false }) {
  const { t } = useTranslation()
  const { session, logout } = useAuth()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [profile, setProfile] = useState(false)
  const root = useRef(null)
  const button = useRef(null)
  const desk = deskLink(session)

  useEffect(() => {
    if (!open) return
    const items = () => [...root.current.querySelectorAll('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]')]
    items()[0]?.focus()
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

  async function signOut() {
    setOpen(false)
    await logout()
    toast.success(t('userMenu.signedOut'))
  }

  return (
    <div className="user-menu" ref={root}>
      <button ref={button} type="button" className="user-menu-button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Avatar name={session.fullName} src={session.image} size={32} />
        {!compact && <span className="user-menu-name">{firstName(session.fullName, t('common.there'))}</span>}
        <span className="ds-sr-only">{t('userMenu.accountFor', { name: session.fullName })}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="user-menu-list" role="menu" aria-label={t('userMenu.account')}>
          <InstituteSwitcher variant="menu" />
          <button type="button" role="menuitem" onClick={() => (setOpen(false), setProfile(true))}><User size={18} aria-hidden="true" /> {t('userMenu.profile')}</button>
          {desk && <a role="menuitem" href={desk}><ExternalLink size={18} aria-hidden="true" /> {t('userMenu.desk')}</a>}
          <LanguageSwitcher variant="menu" />
          <AppearanceMenu />
          {!session.local && <button type="button" role="menuitem" onClick={signOut}><LogOut size={18} aria-hidden="true" /> {t('userMenu.signOut')}</button>}
        </div>
      )}
      {profile && (
        <Modal title={t('userMenu.yourProfile')} onClose={() => setProfile(false)} footer={<Button onClick={() => setProfile(false)}>{t('common.close')}</Button>}>
          <div className="profile">
            <Avatar name={session.fullName} src={session.image} size={72} />
            <div>
              <p className="profile-name">{session.fullName}</p>
              {!session.local && <p className="profile-email">{session.user}</p>}
              <Badge tone="primary">{session.local ? t('userMenu.demoMode') : t(`userMenu.role.${session.role}`, { defaultValue: session.role })}</Badge>
            </div>
          </div>
          {session.local && <p className="profile-note">{t('userMenu.demoNote')}</p>}
        </Modal>
      )}
    </div>
  )
}
