import { Outlet } from 'react-router-dom'
import TopBar from './TopBar.jsx'

/** The frame of every page except the lab: skip link, top bar, and the page itself. */
export default function AppShell() {
  return (
    <div className="ds-app app-shell">
      <a className="ds-skip" href="#main">Skip to the page</a>
      <TopBar />
      <main id="main" className="app-main" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  )
}
