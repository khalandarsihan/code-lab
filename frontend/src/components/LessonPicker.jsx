import { useEffect, useRef, useState } from 'react'
import { useDialog } from '../hooks/useDialog.js'
import { listProgress } from '../adapters/progressAdapter.js'

export default function LessonPicker({ catalog, currentId, onPick, onClose }) {
  const [done, setDone] = useState({})
  const boxRef = useRef(null)
  useDialog(boxRef, onClose)

  useEffect(() => {
    listProgress().then(setDone)
  }, [])

  const tracks = []
  for (const l of catalog) {
    let t = tracks.find((x) => x.name === l.track)
    if (!t) tracks.push((t = { name: l.track, lessons: [] }))
    t.lessons.push(l)
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={boxRef} className="dialog dialog-wide" role="dialog" aria-modal="true" aria-labelledby="picker-title">
        <div className="dialog-head">
          <h2 id="picker-title">Choose a lesson</h2>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
        {tracks.map((t) => (
          <section key={t.name} className="picker-track">
            <h3>{t.name}</h3>
            <ul>
              {t.lessons.map((l) => {
                const complete = done[l.id]?.status === 'completed'
                return (
                  <li key={l.id}>
                    <button
                      data-autofocus={l.id === currentId ? true : undefined}
                      className={`picker-item${l.id === currentId ? ' current' : ''}`}
                      onClick={() => onPick(l.id)}
                      aria-current={l.id === currentId ? 'true' : undefined}
                    >
                      <span className={`tick${complete ? ' done' : ''}`} aria-hidden="true">{complete ? '✓' : ''}</span>
                      <span className="picker-title">{l.title}</span>
                      <span className="picker-meta">Grade {l.grade} · {l.taskCount} tasks</span>
                      {complete && <span className="sr-only">Completed</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
