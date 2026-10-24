import Timer from './Timer.jsx'

export default function LabTopBar({ lesson, taskIndex, passedCount, getSeconds, onOpenLessons, session, onLogout }) {
  return (
    <header className="topbar">
      <div className="topbar-title">
        <nav aria-label="Breadcrumb" className="breadcrumb">
          <span>{lesson?.track ?? '…'}</span>
          <span aria-hidden="true"> › </span>
          <span>{lesson?.title ?? 'Loading'}</span>
        </nav>
        <h1>{lesson?.title ?? 'Code Lab'}</h1>
      </div>
      <div className="topbar-right">
        {lesson && (
          <div className="progress-chip" aria-label={`Task ${taskIndex + 1} of ${lesson.tasks.length}`}>
            <span>Task {taskIndex + 1} of {lesson.tasks.length}</span>
            <span
              className="progress-bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={lesson.tasks.length}
              aria-valuenow={passedCount}
              aria-label="Tasks completed"
            >
              <span style={{ width: `${(passedCount / lesson.tasks.length) * 100}%` }} />
            </span>
          </div>
        )}
        {lesson && <Timer getSeconds={getSeconds} />}
        <button className="btn btn-primary" onClick={onOpenLessons}>Lessons</button>
        {session && (
          <div className="user-chip">
            <span className="user-name" title={session.user}>{session.fullName}</span>
            <a
              href="/login"
              onClick={(e) => {
                e.preventDefault()
                onLogout()
              }}
            >
              Log out
            </a>
          </div>
        )}
      </div>
    </header>
  )
}
