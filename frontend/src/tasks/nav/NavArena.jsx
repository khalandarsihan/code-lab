import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { distanceMounts, lineMounts, rayOf, floorSpot } from '../checkers/nav/layout.js'
import { ambientAt } from '../checkers/nav/world.js'

const RAD = Math.PI / 180
const BEAM_HALF = 7 // degrees: how wide a distance beam is drawn (the sensor itself is one thin ray)
const cx = (n) => Math.round(n * 100) / 100

/** A circular or rectangular zone, or an obstacle, as SVG props. */
function Shape({ item, ...rest }) {
  return item.shape === 'circle' ? <circle cx={item.x} cy={item.y} r={item.r} {...rest} /> : <rect x={item.x} y={item.y} width={item.w} height={item.h} {...rest} />
}
const centreOf = (z) => (z.shape === 'circle' ? [z.x, z.y] : [z.x + z.w / 2, z.y + z.h / 2])

/**
 * The navigation robot's world as a top-down SVG picture (1 unit = 1 cm). Nothing is colour-only: walls and obstacles are hatched,
 * the goal has a flag, distance beams are solid with a dot where they hit and dashed when they see nothing, the failure point is
 * a cross. `frame` is a frame from the engine (position, heading, sensor readings, lamp, pushed discs).
 */
export default function NavArena({ world, frame, trail = [], failure = null, label, showSensors = true }) {
  const { t } = useTranslation()
  const uid = useId().replace(/:/g, '')
  const R = world.robot
  const W = world.width
  const H = world.height
  const pose = { x: frame.x, y: frame.y, heading: frame.h }
  const dark = world.light ? (1 - ambientAt(world.light, frame.t) / 100) * 0.55 : 0
  const trailPoints = trail.length > 1 ? trail.map(([x, y]) => `${cx(x)},${cx(y)}`).join(' ') : ''
  const sizeText = { width: Math.round(W), height: Math.round(H) }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="nav-svg" role="img" aria-label={label ?? t('nav.arena.summary', sizeText)} style={{ aspectRatio: `${W} / ${H}` }}>
      <defs>
        <pattern id={`${uid}-hatch`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="5" fill="var(--scene-hatch-base)" />
          <line x1="0" y1="0" x2="0" y2="5" stroke="var(--scene-hatch-line)" strokeWidth="2" />
        </pattern>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0" stopColor="#fde047" stopOpacity="0.95" />
          <stop offset="1" stopColor="#fde047" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-sun`}>
          <stop offset="0" stopColor="#fbbf24" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fbbf24" stopOpacity="0" />
        </radialGradient>
        {world.ring && <clipPath id={`${uid}-ring`}><circle cx={world.ring.cx} cy={world.ring.cy} r={world.ring.r} /></clipPath>}
      </defs>

      {/* the floor */}
      <rect width={W} height={H} fill="var(--scene-outer)" />
      {world.ring ? (
        <circle cx={world.ring.cx} cy={world.ring.cy} r={world.ring.r} fill="var(--scene-floor)" stroke="var(--scene-ink)" strokeWidth="1.5" />
      ) : (
        <rect width={W} height={H} fill="var(--scene-floor)" />
      )}
      <g clipPath={world.ring ? `url(#${uid}-ring)` : undefined} className="nav-grid" aria-hidden="true">
        {Array.from({ length: Math.floor(W / 20) }, (_, i) => <line key={`v${i}`} x1={(i + 1) * 20} y1="0" x2={(i + 1) * 20} y2={H} stroke="var(--scene-grid)" strokeWidth="0.4" />)}
        {Array.from({ length: Math.floor(H / 20) }, (_, i) => <line key={`h${i}`} x1="0" y1={(i + 1) * 20} x2={W} y2={(i + 1) * 20} stroke="var(--scene-grid)" strokeWidth="0.4" />)}
      </g>

      {/* zones under everything else */}
      {world.zones.map((z) => (
        <g key={z.id}>
          <Shape item={z} fill={z.kind === 'goal' ? 'var(--scene-goal-fill)' : z.kind === 'start' ? 'var(--scene-start-fill)' : 'var(--scene-zone-fill)'} fillOpacity="0.9" stroke={z.kind === 'goal' ? 'var(--scene-goal)' : 'var(--scene-accent)'} strokeWidth="1.2" strokeDasharray="4 3" />
          {z.kind === 'goal' && (() => {
            const [gx, gy] = centreOf(z)
            return <path d={`M${gx - 3} ${gy + 7}V${gy - 7}l9 3.5l-9 3.5`} fill="var(--scene-goal)" stroke="var(--scene-goal-edge)" strokeWidth="1" strokeLinejoin="round" />
          })()}
        </g>
      ))}

      {/* painted lines */}
      {world.lines.map((l, i) => <polyline key={i} points={l.points.map((p) => `${cx(p[0])},${cx(p[1])}`).join(' ')} fill="none" stroke={`hsl(0 0% ${Math.min(35, l.dark * 0.4 + 8)}%)`} strokeWidth={l.width} strokeLinecap="round" strokeLinejoin="round" />)}

      {/* light sources */}
      {world.light?.sources.map((s, i) => (
        <g key={i}>
          <circle cx={s.x} cy={s.y} r={s.radius * 0.7} fill={`url(#${uid}-sun)`} />
          <circle cx={s.x} cy={s.y} r="3" fill="#f59e0b" stroke="#78350f" strokeWidth="0.8" />
        </g>
      ))}

      {/* obstacles, walls and the arena edge */}
      {world.obstacles.map((o, i) => <Shape key={i} item={o} fill={`url(#${uid}-hatch)`} stroke="var(--scene-ink)" strokeWidth="1.2" />)}
      {world.walls.map((w, i) => <line key={i} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke="var(--scene-ink)" strokeWidth="3" strokeLinecap="round" />)}
      {!world.ring && <rect x="0" y="0" width={W} height={H} fill="none" stroke="var(--scene-ink)" strokeWidth="3" />}

      {/* the path so far */}
      {trailPoints && <polyline points={trailPoints} fill="none" stroke="var(--scene-accent)" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="0.1 3" />}

      {/* discs the robot can push */}
      {world.targets.map((tg, i) => {
        const [bx, by] = frame.b?.[i] ?? [tg.x, tg.y]
        return (
          <g key={i}>
            <circle cx={bx} cy={by} r={tg.r} fill="#fb923c" stroke="#7c2d12" strokeWidth="1.2" />
            <circle cx={bx} cy={by} r={tg.r * 0.45} fill="none" stroke="#7c2d12" strokeWidth="0.9" />
          </g>
        )
      })}

      {/* a dim room when the light is low */}
      {dark > 0 && <rect width={W} height={H} fill="#0b1030" fillOpacity={dark} pointerEvents="none" />}

      {/* the lamp glow */}
      {frame.lamp > 0 && <circle cx={frame.x} cy={frame.y} r={R.radius * 4.5} fill={`url(#${uid}-glow)`} fillOpacity={frame.lamp / 100} />}

      {/* sensor beams and floor spots */}
      {showSensors && (
        <g>
          {Object.entries(distanceMounts(R)).filter(([name]) => frame.s[name] !== undefined).map(([name, [, angle]]) => {
            const reading = frame.s[name]
            const hit = reading < R.maxRange - 0.01
            const { ox, oy, dx, dy } = rayOf(R, pose, angle)
            const ex = ox + dx * reading
            const ey = oy + dy * reading
            const a1 = (frame.h + angle - BEAM_HALF) * RAD
            const a2 = (frame.h + angle + BEAM_HALF) * RAD
            const fan = `M${cx(ox)} ${cx(oy)}L${cx(ox + Math.sin(a1) * reading)} ${cx(oy - Math.cos(a1) * reading)}L${cx(ox + Math.sin(a2) * reading)} ${cx(oy - Math.cos(a2) * reading)}Z`
            return (
              <g key={name} className={`nav-beam${hit ? ' is-hit' : ''}`}>
                <path d={fan} fill={hit ? 'var(--scene-hit)' : 'var(--scene-ray)'} fillOpacity={hit ? 0.2 : 0.1} />
                <line x1={ox} y1={oy} x2={ex} y2={ey} stroke={hit ? 'var(--scene-hit)' : 'var(--scene-ray)'} strokeWidth={hit ? 1.1 : 0.7} strokeDasharray={hit ? undefined : '3 2'} />
                {hit && <circle cx={ex} cy={ey} r="1.8" fill="var(--scene-hit)" stroke="var(--scene-eye)" strokeWidth="0.6" />}
              </g>
            )
          })}
          {Object.entries(lineMounts(R)).filter(([name]) => frame.s[name] !== undefined).map(([name, lateral]) => {
            const spot = floorSpot(R, pose, lateral)
            const v = frame.s[name]
            return <circle key={name} cx={spot.x} cy={spot.y} r="1.5" fill={`hsl(0 0% ${v}%)`} stroke="#f59e0b" strokeWidth="0.8" />
          })}
        </g>
      )}

      {/* the scripted sumo opponent: the same kind of robot, in orange */}
      {frame.o && world.opponent && (
        <g transform={`translate(${cx(frame.o[0])} ${cx(frame.o[1])}) rotate(${cx(frame.o[2])})`} className="nav-opponent">
          <rect x={-world.opponent.radius - 0.6} y={-world.opponent.radius * 0.55} width="2.6" height={world.opponent.radius * 1.1} rx="0.8" fill="var(--scene-wheel)" />
          <rect x={world.opponent.radius - 2} y={-world.opponent.radius * 0.55} width="2.6" height={world.opponent.radius * 1.1} rx="0.8" fill="var(--scene-wheel)" />
          <circle r={world.opponent.radius} fill="#c2410c" stroke="#431407" strokeWidth="1.2" />
          <path d={`M${-world.opponent.radius * 0.7} ${-world.opponent.radius * 0.1}L${world.opponent.radius * 0.7} ${-world.opponent.radius * 0.1}M${-world.opponent.radius * 0.55} ${-world.opponent.radius * 0.5}L${-world.opponent.radius * 0.2} ${-world.opponent.radius * 0.3}M${world.opponent.radius * 0.55} ${-world.opponent.radius * 0.5}L${world.opponent.radius * 0.2} ${-world.opponent.radius * 0.3}`} fill="none" stroke="#fff" strokeWidth="1.1" strokeLinecap="round" />
          <path d={`M${-world.opponent.radius * 0.45} ${-world.opponent.radius * 0.95}L0 ${-world.opponent.radius * 1.35}L${world.opponent.radius * 0.45} ${-world.opponent.radius * 0.95}Z`} fill="#fde68a" stroke="#431407" strokeWidth="0.8" strokeLinejoin="round" />
        </g>
      )}

      {/* the robot: drawn pointing up, then turned to its heading */}
      <g transform={`translate(${cx(frame.x)} ${cx(frame.y)}) rotate(${cx(frame.h)})`} className="nav-robot">
        <rect x={-R.radius - 0.6} y={-R.radius * 0.55} width="2.6" height={R.radius * 1.1} rx="0.8" fill="var(--scene-wheel)" />
        <rect x={R.radius - 2} y={-R.radius * 0.55} width="2.6" height={R.radius * 1.1} rx="0.8" fill="var(--scene-wheel)" />
        <circle r={R.radius} fill="var(--scene-robot)" stroke="var(--scene-robot-edge)" strokeWidth="1.2" />
        <circle cx={-R.radius * 0.35} cy={-R.radius * 0.25} r={R.radius * 0.22} fill="var(--scene-eye)" />
        <circle cx={R.radius * 0.35} cy={-R.radius * 0.25} r={R.radius * 0.22} fill="var(--scene-eye)" />
        <circle cx={-R.radius * 0.35} cy={-R.radius * 0.3} r={R.radius * 0.1} fill="var(--scene-pupil)" />
        <circle cx={R.radius * 0.35} cy={-R.radius * 0.3} r={R.radius * 0.1} fill="var(--scene-pupil)" />
        <path d={`M${-R.radius * 0.45} ${-R.radius * 0.95}L0 ${-R.radius * 1.35}L${R.radius * 0.45} ${-R.radius * 0.95}Z`} fill="#f59e0b" stroke="#78350f" strokeWidth="0.8" strokeLinejoin="round" />
        {R.sensors.bumper && <path d={`M${-R.radius * 0.8} ${-R.radius * 0.55}A${R.radius} ${R.radius} 0 0 1 ${R.radius * 0.8} ${-R.radius * 0.55}`} fill="none" stroke={frame.s.bumper ? '#dc2626' : '#a5b4fc'} strokeWidth="1.4" strokeLinecap="round" />}
      </g>

      {/* where it went wrong */}
      {failure && (
        <g className="nav-failure" transform={`translate(${cx(failure.x)} ${cx(failure.y)})`}>
          <circle r="7" fill="#fee2e2" fillOpacity="0.55" stroke="#b91c1c" strokeWidth="1.4" />
          <path d="M-4 -4L4 4M4 -4L-4 4" stroke="#b91c1c" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
    </svg>
  )
}
