import { useTranslation } from 'react-i18next'
import CircuitWorkspace from './workspaces/CircuitWorkspace.jsx'
import FileExplorerWorkspace from './workspaces/FileExplorerWorkspace.jsx'
import FillBlanksWorkspace from './workspaces/FillBlanksWorkspace.jsx'
import HotspotWorkspace from './workspaces/HotspotWorkspace.jsx'
import MatchWorkspace from './workspaces/MatchWorkspace.jsx'
import PasswordMeterWorkspace from './workspaces/PasswordMeterWorkspace.jsx'
import McqWorkspace from './workspaces/McqWorkspace.jsx'
import ScenarioWorkspace from './workspaces/ScenarioWorkspace.jsx'
import RobotGridWorkspace from './workspaces/RobotGridWorkspace.jsx'
import RobotNavWorkspace from './workspaces/RobotNavWorkspace.jsx'
import SortWorkspace from './workspaces/SortWorkspace.jsx'
import SpreadsheetWorkspace from './workspaces/SpreadsheetWorkspace.jsx'
import TypingWorkspace from './workspaces/TypingWorkspace.jsx'
import './tasks.css'

// One workspace per task type. A new type is one more component here, one checker in checkers/, and strings under tasks.*.
export const WORKSPACES = {
  mcq: McqWorkspace,
  match: MatchWorkspace,
  sort: SortWorkspace,
  hotspot: HotspotWorkspace,
  scenario: ScenarioWorkspace,
  typing: TypingWorkspace,
  fileexplorer: FileExplorerWorkspace,
  spreadsheet: SpreadsheetWorkspace,
  fillblanks: FillBlanksWorkspace,
  passwordmeter: PasswordMeterWorkspace,
  robot_grid: RobotGridWorkspace,
  robot_nav: RobotNavWorkspace,
  robot_sumo: RobotNavWorkspace,
  circuit: CircuitWorkspace,
}

/**
 * The right-hand side for a non-code task. `spec` is the PUBLIC spec (no answers); `feedback` is the `details` of the
 * last check; `onCheck(answer)` lets a workspace (the story) ask for a check by itself.
 */
export default function TaskWorkspace({ type, toolbar, ...props }) {
  const { t } = useTranslation()
  const Impl = WORKSPACES[type]
  if (!Impl) return <div className="workspace">{t('tasks.unknownType', { type })}</div>
  return (
    <div className="workspace task-workspace" data-task-type={type}>
      {toolbar}
      <div className="tw-scroll">
        <Impl {...props} />
      </div>
    </div>
  )
}

/** The same strip as the code workspaces have: a title, "Start again" and full screen. */
export function TaskToolbar({ onReset, fullscreen, onToggleFullscreen }) {
  const { t } = useTranslation()
  return (
    <div className="ws-toolbar">
      <span className="ws-title">{t('tasks.workspace')}</span>
      <div>
        <button type="button" className="btn btn-small" onClick={onReset}>{t('tasks.reset')}</button>
        <button type="button" className="btn btn-small" onClick={onToggleFullscreen} aria-pressed={fullscreen}>
          {fullscreen ? t('lab.exitFullscreen') : t('lab.fullscreen')}
        </button>
      </div>
    </div>
  )
}
