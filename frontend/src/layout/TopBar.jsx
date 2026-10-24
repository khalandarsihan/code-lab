import { BookOpen, ClipboardList, GraduationCap, Home } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { isTeacherRole, roleHome } from '../auth/routing.js'
import Logo from '../ui/Logo.jsx'
import UserMenu from './UserMenu.jsx'

/** Logo and app name, Home, Courses (and Teacher for teachers), and the user menu. */
export default function TopBar() {
  const { session } = useAuth()
  const teacher = !session.local && isTeacherRole(session.role)
  return (
    <header className="app-topbar">
      <div className="app-topbar-inner">
        <Link to={session.local ? '/home' : roleHome(session.role)} className="app-brand" aria-label="Code Lab home">
          <Logo />
        </Link>
        <nav aria-label="Main" className="app-nav">
          <NavLink to="/home"><Home size={18} aria-hidden="true" /><span>Home</span></NavLink>
          <NavLink to="/courses"><BookOpen size={18} aria-hidden="true" /><span>Courses</span></NavLink>
          {teacher && <NavLink to="/teacher" end><GraduationCap size={18} aria-hidden="true" /><span>Teacher</span></NavLink>}
          {teacher && <NavLink to="/teacher/tests"><ClipboardList size={18} aria-hidden="true" /><span>Tests</span></NavLink>}
        </nav>
        <UserMenu />
      </div>
    </header>
  )
}
