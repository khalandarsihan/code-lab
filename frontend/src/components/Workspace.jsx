import { useTranslation } from 'react-i18next'
import PythonWorkspace from './PythonWorkspace.jsx'
import WebWorkspace from './WebWorkspace.jsx'
import SqlWorkspace from './SqlWorkspace.jsx'

// Pluggable: a new kind of lab (SQL, or an embedded terminal iframe for
// Linux/Git/Docker) is one more component in this table.
const workspaces = {
  python: PythonWorkspace,
  web: WebWorkspace,
  sql: SqlWorkspace,
}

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
  return <Impl {...props} toolbar={toolbar} />
}
