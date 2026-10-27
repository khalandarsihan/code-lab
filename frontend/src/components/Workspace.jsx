import { useTranslation } from 'react-i18next'
import { LazyBoundary, lazyComponent } from '../ui/lazy.jsx'

// Each kind of lab is fetched when a lesson of that kind opens (the code editor and its languages are the big part).
const PythonWorkspace = lazyComponent(() => import('./PythonWorkspace.jsx'))
const WebWorkspace = lazyComponent(() => import('./WebWorkspace.jsx'))
const SqlWorkspace = lazyComponent(() => import('./SqlWorkspace.jsx'))

// Pluggable: a new kind of lab (SQL, or an embedded terminal iframe for
// Linux/Git/Docker) is one more component in this table.
const workspaces = {
  python: PythonWorkspace,
  web: WebWorkspace,
  sql: SqlWorkspace,
}

export const preloadWorkspace = (runtime) => workspaces[runtime]?.preload()

export default function Workspace({ runtime, fullscreen, onToggleFullscreen, onReset, ...props }) {
  const { t } = useTranslation()
  const Impl = workspaces[runtime]
  const toolbar = (
    <div className="ws-toolbar">
      <span className="ws-title">{t('lab.workspace')}</span>
      <div>
        <button className="btn btn-small" onClick={onReset}>{t('lab.reset')}</button>
        <button
          className="btn btn-small"
          onClick={onToggleFullscreen}
          aria-pressed={fullscreen}
        >
          {fullscreen ? t('lab.exitFullscreen') : t('lab.fullscreen')}
        </button>
      </div>
    </div>
  )
  if (!Impl) return <div className="workspace">{t('lab.notAvailable', { runtime })}</div>
  return (
    <LazyBoundary>
      <Impl {...props} toolbar={toolbar} />
    </LazyBoundary>
  )
}
