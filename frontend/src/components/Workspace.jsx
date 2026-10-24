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
  const Impl = workspaces[runtime]
  const toolbar = (
    <div className="ws-toolbar">
      <span className="ws-title">Workspace</span>
      <div>
        <button className="btn btn-small" onClick={onReset}>↺ Reset</button>
        <button
          className="btn btn-small"
          onClick={onToggleFullscreen}
          aria-pressed={fullscreen}
        >
          {fullscreen ? '⤡ Exit full screen' : '⤢ Full screen'}
        </button>
      </div>
    </div>
  )
  if (!Impl) return <div className="workspace">This kind of lesson ({runtime}) is not available yet.</div>
  return <Impl {...props} toolbar={toolbar} />
}
