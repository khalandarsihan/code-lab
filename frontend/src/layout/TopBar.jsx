import { useTranslation } from 'react-i18next'
import { Award, BookOpen, Building2, ClipboardList, Database, GraduationCap, Home, Settings2 } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { canAdministerInstitute, canManageCertificates, canManageInstitutes, isTeacherRole, roleHome } from '../auth/routing.js'
import RewardsChip from '../rewards/RewardsChip.jsx'
import Logo from '../ui/Logo.jsx'
import InstituteSwitcher from './InstituteSwitcher.jsx'
import UserMenu from './UserMenu.jsx'

/** Logo and app name, Home, Courses (and Teacher for teachers), and the user menu. */
export default function TopBar() {
  const { t } = useTranslation()
  const { session } = useAuth()
  const teacher = !session.local && isTeacherRole(session.role)
  return (
    <header className="app-topbar">
      <div className="app-topbar-inner">
        <Link to={session.local ? '/home' : roleHome(session.role)} className="app-brand" aria-label={t('nav.brand')}>
          <Logo />
        </Link>
        <nav aria-label={t('nav.main')} className="app-nav">
          <NavLink to="/home"><Home size={18} aria-hidden="true" /><span>{t('nav.home')}</span></NavLink>
          <NavLink to="/courses"><BookOpen size={18} aria-hidden="true" /><span>{t('nav.courses')}</span></NavLink>
          <NavLink to="/playground"><Database size={18} aria-hidden="true" /><span>{t('nav.playground')}</span></NavLink>
          {teacher && <NavLink to="/teacher" end><GraduationCap size={18} aria-hidden="true" /><span>{t('nav.teacher')}</span></NavLink>}
          {teacher && <NavLink to="/teacher/tests"><ClipboardList size={18} aria-hidden="true" /><span>{t('nav.tests')}</span></NavLink>}
          {canManageInstitutes(session) && <NavLink to="/admin/institutes"><Building2 size={18} aria-hidden="true" /><span>{t('nav.institutes')}</span></NavLink>}
          {canAdministerInstitute(session) && <NavLink to="/admin/institute"><Settings2 size={18} aria-hidden="true" /><span>{t('nav.institute')}</span></NavLink>}
          {canManageCertificates(session) && <NavLink to="/admin/certificates"><Award size={18} aria-hidden="true" /><span>{t('nav.certificates')}</span></NavLink>}
        </nav>
        <div className="app-topbar-end">
          <InstituteSwitcher />
          <RewardsChip />
          <UserMenu />
        </div>
      </div>
    </header>
  )
}
