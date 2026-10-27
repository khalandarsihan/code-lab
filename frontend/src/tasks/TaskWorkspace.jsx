import { useTranslation } from 'react-i18next'
import FileExplorerWorkspace from './workspaces/FileExplorerWorkspace.jsx'
import FillBlanksWorkspace from './workspaces/FillBlanksWorkspace.jsx'
import HotspotWorkspace from './workspaces/HotspotWorkspace.jsx'
import MatchWorkspace from './workspaces/MatchWorkspace.jsx'
import PasswordMeterWorkspace from './workspaces/PasswordMeterWorkspace.jsx'
import McqWorkspace from './workspaces/McqWorkspace.jsx'
import ScenarioWorkspace from './workspaces/ScenarioWorkspace.jsx'
import SortWorkspace from './workspaces/SortWorkspace.jsx'
import SpreadsheetWorkspace from './workspaces/SpreadsheetWorkspace.jsx'
import TraceTableWorkspace from './workspaces/TraceTableWorkspace.jsx'
import TypingWorkspace from './workspaces/TypingWorkspace.jsx'
import { LazyBoundary, lazyComponent } from '../ui/lazy.jsx'
import './tasks.css'

// The robot and circuit workspaces bring the simulators and the code editor: fetched only when such a task opens.
const AutomationWorkspace = lazyComponent(() => import('./workspaces/AutomationWorkspace.jsx'))
// The machine-learning workspaces bring the ML engine: fetched only when such a task opens.
const AiCheckWorkspace = lazyComponent(() => import('./workspaces/AiCheckWorkspace.jsx'))
const MlClassifyWorkspace = lazyComponent(() => import('./workspaces/MlClassifyWorkspace.jsx'))
const MlIntentWorkspace = lazyComponent(() => import('./workspaces/MlIntentWorkspace.jsx'))
const MlTreeWorkspace = lazyComponent(() => import('./workspaces/MlTreeWorkspace.jsx'))
const CircuitWorkspace = lazyComponent(() => import('./workspaces/CircuitWorkspace.jsx'))
const RobotGridWorkspace = lazyComponent(() => import('./workspaces/RobotGridWorkspace.jsx'))
const RobotNavWorkspace = lazyComponent(() => import('./workspaces/RobotNavWorkspace.jsx'))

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
  automation: AutomationWorkspace,
  trace_table: TraceTableWorkspace,
  ml_classify: MlClassifyWorkspace,
  ml_tree: MlTreeWorkspace,
  ml_intent: MlIntentWorkspace,
  ai_check: AiCheckWorkspace,
}

/** Fetches the code of a task type's workspace ahead of time (a no-op for the types that are always loaded). */
export const preloadTaskWorkspace = (type) => WORKSPACES[type]?.preload?.()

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
        <LazyBoundary>
          <Impl {...props} />
        </LazyBoundary>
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
