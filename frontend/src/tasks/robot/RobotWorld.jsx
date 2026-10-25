import { useTranslation } from 'react-i18next'
import { rowDescriptions } from './describe.js'

const CELL = 44

/**
 * The robot's world as an SVG picture. The robot slides and turns between frames (CSS transitions, switched off for people who
 * asked for less motion). Nothing here is colour-only: walls are hatched, the goal has a flag, items are diamonds, keys have teeth,
 * doors have a lock, and a crash is a cross. `frame` is a frame from the engine; `angle` the robot's turn in degrees.
 */
export default function RobotWorld({ world, frame, angle, moveMs, reducedMotion, crash, trail = [] }) {
  const { t } = useTranslation()
  const w = world.width * CELL
  const h = world.height * CELL
  const pos = (x, y) => `translate(${x * CELL}px, ${y * CELL}px)`
  const dirName = (d) => t(`robot.dir.${d}`)
  const transition = reducedMotion ? 'none' : `transform ${moveMs}ms linear`
  const openDoors = new Set(frame.doors)
  const lying = frame.items.map(([id, x, y]) => ({ id, x, y, kind: world.items[id].kind }))
  const summary = t('robot.world.summary', {
    width: world.width, height: world.height, col: frame.x + 1, row: frame.y + 1, dir: dirName(frame.dir),
    goal: world.goal ? t('robot.world.goalAt', { col: world.goal.x + 1, row: world.goal.y + 1 }) : t('robot.world.noGoal'),
  })
  const rows = rowDescriptions(world, frame)
  const word = (part) => (part.startsWith('robot.') ? t('robot.world.robotFacing', { dir: dirName(part.slice(6)) }) : t(`robot.world.cell.${part}`))

  return (
    <figure className="robot-world">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={summary} className="robot-svg" style={{ aspectRatio: `${w} / ${h}` }}>
        <defs>
          <pattern id="rw-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="var(--scene-hatch-base)" />
            <line x1="0" y1="0" x2="0" y2="8" stroke="var(--scene-hatch-line)" strokeWidth="3" />
          </pattern>
        </defs>
        <rect width={w} height={h} fill="var(--scene-floor)" />
        {Array.from({ length: world.height }, (_, y) => Array.from({ length: world.width }, (_, x) => (
          <rect key={`${x},${y}`} x={x * CELL} y={y * CELL} width={CELL} height={CELL} fill={(x + y) % 2 ? 'var(--scene-floor-alt)' : 'var(--scene-floor)'} stroke="var(--scene-grid)" />
        )))}
        {trail.length > 1 && (
          <polyline points={trail.map(([x, y]) => `${x * CELL + CELL / 2},${y * CELL + CELL / 2}`).join(' ')} fill="none" stroke="var(--scene-accent)" strokeOpacity="0.45" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 11" />
        )}
        {world.dropZones.map((p) => (
          <rect key={`d${p.x},${p.y}`} x={p.x * CELL + 5} y={p.y * CELL + 5} width={CELL - 10} height={CELL - 10} rx="6" fill="var(--scene-zone-fill)" stroke="var(--scene-accent)" strokeWidth="2.5" strokeDasharray="5 4" />
        ))}
        {world.walls.map((p) => <rect key={`w${p.x},${p.y}`} x={p.x * CELL + 1} y={p.y * CELL + 1} width={CELL - 2} height={CELL - 2} rx="4" fill="url(#rw-hatch)" stroke="var(--scene-ink)" strokeWidth="2" />)}
        {world.doors.map((p) => {
          const open = openDoors.has(`${p.x},${p.y}`)
          return (
            <g key={`o${p.x},${p.y}`} transform={`translate(${p.x * CELL}, ${p.y * CELL})`}>
              <rect x="4" y="4" width={CELL - 8} height={CELL - 8} rx="5" fill={open ? '#fef3c7' : '#b45309'} stroke="#78350f" strokeWidth="2.5" strokeDasharray={open ? '4 4' : undefined} />
              {!open && <><rect x="15" y="21" width="14" height="11" rx="2" fill="#fff" /><path d="M17 21v-4a5 5 0 0 1 10 0v4" fill="none" stroke="#fff" strokeWidth="2.5" /></>}
            </g>
          )
        })}
        {world.goal && (
          <g transform={`translate(${world.goal.x * CELL}, ${world.goal.y * CELL})`}>
            <rect x="3" y="3" width={CELL - 6} height={CELL - 6} rx="8" fill="var(--scene-goal-fill)" stroke="var(--scene-goal)" strokeWidth="2.5" />
            <path d="M16 33V11l14 5.5L16 22" fill="var(--scene-goal)" stroke="var(--scene-goal-edge)" strokeWidth="2" strokeLinejoin="round" />
          </g>
        )}
        {lying.map((it) => (
          <g key={it.id} transform={`translate(${it.x * CELL}, ${it.y * CELL})`}>
            {it.kind === 'key' ? (
              <g fill="none" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round"><circle cx="15" cy="17" r="6" fill="#fcd34d" /><path d="M20 21l12 12M27 28l4-4M31 32l4-4" /></g>
            ) : (
              <path d="M22 7l11 15-11 15L11 22z" fill="#fb923c" stroke="#7c2d12" strokeWidth="2.5" strokeLinejoin="round" />
            )}
          </g>
        ))}
        {crash && (
          <g transform={`translate(${crash.x * CELL}, ${crash.y * CELL})`} className="robot-crash">
            <rect x="2" y="2" width={CELL - 4} height={CELL - 4} rx="6" fill="none" stroke="var(--scene-hit)" strokeWidth="4" />
            <path d="M12 12l20 20M32 12L12 32" stroke="var(--scene-hit)" strokeWidth="5" strokeLinecap="round" />
          </g>
        )}
        <g style={{ transform: pos(frame.x, frame.y), transition }} className="robot-body">
          <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: `${CELL / 2}px ${CELL / 2}px`, transition }}>
            <rect x="7" y="9" width="30" height="28" rx="8" fill="var(--scene-robot)" stroke="var(--scene-robot-edge)" strokeWidth="2.5" />
            <circle cx="16" cy="22" r="4" fill="var(--scene-eye)" /><circle cx="28" cy="22" r="4" fill="var(--scene-eye)" />
            <circle cx="16" cy="22" r="1.8" fill="var(--scene-pupil)" /><circle cx="28" cy="22" r="1.8" fill="var(--scene-pupil)" />
            <path d="M22 2l8 9H14z" fill="#f59e0b" stroke="#78350f" strokeWidth="2" strokeLinejoin="round" />
          </g>
          {frame.held.length > 0 && <circle cx="36" cy="10" r="7" fill="#fb923c" stroke="#7c2d12" strokeWidth="2.5" />}
        </g>
      </svg>
      <details className="robot-textgrid">
        <summary>{t('robot.world.asText')}</summary>
        <ol>
          {rows.map((cells, y) => (
            <li key={y}>{t('robot.world.row', { row: y + 1 })}: {cells.map((parts) => parts.map(word).join(' + ')).join('; ')}</li>
          ))}
        </ol>
      </details>
    </figure>
  )
}
