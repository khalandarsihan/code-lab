import { useId } from 'react'
import { hourOf } from '../checkers/auto/env.js'

// The pictures: original SVG drawings of the machines an automation task can control. They only DRAW the state they are given:
// { v: { variable: value }, a: { machine: { on, level, state } }, t } for an environment `env`. Colours are CSS variables (auto.css),
// so they follow light and dark mode. Every machine also has a word next to it in the page (the "machines" list), so no meaning is
// carried by colour or motion alone, and the motion (a spinning fan, flowing water, rain) stops with prefers-reduced-motion.
//
// Names the pictures look for (an environment that does not have one simply leaves that part out):
//   greenhouse   vars temperature, moisture, sun, tank, rain, door_open; machines heater, fan, pump, lamp
//   junction     vars cars_ns, cars_ew, ped_wait; machines ns_light, ew_light (red/amber/green), walk (stop/walk)
//   door         vars door_pos (0 closed - 100 open), person; machines door_motor (stop/open/close), buzzer
//   alarm        vars door_open, armed, intruder; machines siren (or alarm), lamp

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const on = (s, name) => Boolean(s.a[name]?.on)
const lvl = (s, name) => s.a[name]?.level ?? 0

/** 0 at night to 1 at noon. */
function daylight(env, s) {
  if (env.vars.sun) return clamp(s.v.sun / (env.vars.sun.max || 100), 0, 1)
  const h = hourOf(env, s.t)
  return h >= 6 && h <= 18 ? Math.sin((Math.PI * (h - 6)) / 12) : 0
}

function Sky({ env, s, w, h }) {
  const d = daylight(env, s)
  const hour = hourOf(env, s.t)
  const sunUp = hour >= 6 && hour <= 18
  const p = sunUp ? (hour - 6) / 12 : ((hour + 6) % 24) / 12 // 0..1 along the arc
  const x = 30 + p * (w - 60)
  const y = 20 + (1 - Math.sin(Math.PI * clamp(p, 0, 1))) * 70
  return (
    <>
      <rect x="0" y="0" width={w} height={h} style={{ fill: `color-mix(in srgb, var(--auto-sky-day) ${Math.round(d * 100)}%, var(--auto-sky-night))` }} />
      {sunUp ? <circle cx={x} cy={y} r="16" className="auto-sun" /> : (
        <g transform={`translate(${x} ${y})`} className="auto-moon"><circle r="13" /><circle cx="6" cy="-3" r="11" className="auto-moon-cut" style={{ fill: `color-mix(in srgb, var(--auto-sky-day) ${Math.round(d * 100)}%, var(--auto-sky-night))` }} /></g>
      )}
    </>
  )
}

function Greenhouse({ env, s, uid }) {
  const has = (n) => env.actIndex[n] !== undefined
  const health = env.vars.moisture ? clamp(s.v.moisture / (env.vars.moisture.max || 100), 0, 1) : 0.7
  const wilting = env.vars.moisture ? s.v.moisture < (env.vars.moisture.safe?.[0] ?? 25) : false
  const rain = env.vars.rain && s.v.rain > 0.5
  const tank = env.vars.tank ? clamp(s.v.tank / env.vars.tank.max, 0, 1) : 0.6
  const doorOpen = env.vars.door_open && s.v.door_open > 0.5
  const plants = [158, 199, 240, 281, 322]
  return (
    <svg viewBox="0 0 480 300" className="auto-svg" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${uid}-glow`}><stop offset="0" stopColor="var(--auto-lamp)" stopOpacity="0.95" /><stop offset="1" stopColor="var(--auto-lamp)" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${uid}-heat`}><stop offset="0" stopColor="var(--auto-fire)" stopOpacity="0.8" /><stop offset="1" stopColor="var(--auto-fire)" stopOpacity="0" /></radialGradient>
      </defs>
      <Sky env={env} s={s} w={480} h={300} />
      <rect x="0" y="232" width="480" height="68" className="auto-grass" />
      {rain && (
        <g className="auto-rain">
          <ellipse cx="330" cy="46" rx="48" ry="20" className="auto-cloud" /><ellipse cx="300" cy="54" rx="34" ry="16" className="auto-cloud" /><ellipse cx="362" cy="56" rx="34" ry="15" className="auto-cloud" />
          {[300, 318, 336, 354, 372].map((x, i) => <line key={x} x1={x} y1="72" x2={x - 6} y2="92" className="auto-drop" style={{ animationDelay: `${i * 0.18}s` }} />)}
        </g>
      )}
      {/* the glass house */}
      <polygon points="110,232 110,152 240,92 370,152 370,232" className="auto-glass" />
      <g className="auto-frame"><polyline points="110,232 110,152 240,92 370,152 370,232" fill="none" /><line x1="240" y1="92" x2="240" y2="232" /><line x1="175" y1="122" x2="175" y2="232" /><line x1="305" y1="122" x2="305" y2="232" /><line x1="110" y1="196" x2="370" y2="196" /></g>
      {env.vars.door_open && <g transform={doorOpen ? 'translate(0 0) skewY(-8)' : ''} className="auto-door"><rect x="338" y="176" width="26" height="56" className={doorOpen ? 'auto-door-panel is-open' : 'auto-door-panel'} /></g>}
      {/* the bed and the plants */}
      <rect x="130" y="218" width="220" height="14" className="auto-soil" />
      {plants.map((x, i) => {
        const hgt = 14 + 40 * health
        const droop = wilting ? 12 : 0
        return (
          <g key={x} className={wilting ? 'auto-plant is-wilting' : 'auto-plant'}>
            <path d={`M${x} 218 q ${i % 2 ? 3 : -3} ${-hgt / 2} ${droop ? droop / 2 : 0} ${-hgt}`} className="auto-stem" fill="none" />
            <ellipse cx={x - 8 + droop / 2} cy={218 - hgt * 0.6 + droop} rx="9" ry="4.5" transform={`rotate(${-25 + droop * 2} ${x - 8} ${218 - hgt * 0.6})`} className="auto-leaf" />
            <ellipse cx={x + 8 + droop / 2} cy={218 - hgt * 0.85 + droop} rx="9" ry="4.5" transform={`rotate(${25 - droop * 2} ${x + 8} ${218 - hgt * 0.85})`} className="auto-leaf" />
            <circle cx={x + droop / 2} cy={218 - hgt + droop / 2} r="5" className="auto-bud" />
          </g>
        )
      })}
      {/* the heater */}
      {has('heater') && (
        <g>
          {on(s, 'heater') && <circle cx="132" cy="214" r="34" fill={`url(#${uid}-heat)`} opacity={0.4 + 0.6 * lvl(s, 'heater')} className="auto-heat" />}
          <rect x="116" y="202" width="30" height="24" rx="4" className="auto-heater" />
          {[207, 214, 221].map((y) => <line key={y} x1="121" y1={y} x2="141" y2={y} className={on(s, 'heater') ? 'auto-coil is-hot' : 'auto-coil'} />)}
        </g>
      )}
      {/* the lamp */}
      {has('lamp') && (
        <g>
          <line x1="205" y1="112" x2="205" y2="134" className="auto-cord" />
          {on(s, 'lamp') && <circle cx="205" cy="146" r="46" fill={`url(#${uid}-glow)`} opacity={0.35 + 0.65 * lvl(s, 'lamp')} />}
          <path d="M195 140 h20 l-4 14 h-12 z" className={on(s, 'lamp') ? 'auto-bulb is-lit' : 'auto-bulb'} />
        </g>
      )}
      {/* the fan */}
      {has('fan') && (
        <g transform="translate(290 136)">
          <circle r="20" className="auto-fanring" />
          <g className={on(s, 'fan') ? 'auto-fan is-on' : 'auto-fan'} style={{ animationDuration: `${(1.4 - 0.9 * lvl(s, 'fan')).toFixed(2)}s` }}>
            {[0, 120, 240].map((r) => <path key={r} d="M0 0 C 6 -6 10 -14 4 -18 C -4 -14 -4 -6 0 0" transform={`rotate(${r})`} className="auto-blade" />)}
            <circle r="3.5" className="auto-hub" />
          </g>
        </g>
      )}
      {/* the water */}
      {(has('pump') || env.vars.tank) && (
        <g>
          <rect x="396" y="150" width="52" height="82" rx="6" className="auto-tank" />
          <rect x="400" y={150 + 4 + 74 * (1 - tank)} width="44" height={74 * tank} className="auto-water" />
          {has('pump') && (
            <>
              <path d="M396 224 L370 224 L350 214 L330 214" className={on(s, 'pump') ? 'auto-pipe is-flowing' : 'auto-pipe'} fill="none" />
              <rect x="372" y="206" width="22" height="30" rx="4" className="auto-pump" />
              <circle cx="383" cy="221" r="6" className={on(s, 'pump') ? 'auto-pump-eye is-on' : 'auto-pump-eye'} />
            </>
          )}
        </g>
      )}
    </svg>
  )
}

function Light({ x, y, state, label }) {
  // red / amber / green: the lit lamp is big with a ring and its letter, so it does not depend on colour
  const lamps = [['red', 'R', 0], ['amber', 'A', 1], ['green', 'G', 2]]
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-13" y="-4" width="26" height="78" rx="7" className="auto-pole" />
      {lamps.map(([name, letter, i]) => {
        const lit = state === name
        return (
          <g key={name} transform={`translate(0 ${12 + i * 24})`}>
            <circle r={lit ? 10 : 8} className={`auto-lamp auto-lamp-${name}${lit ? ' is-lit' : ''}`} />
            {lit && <text textAnchor="middle" y="4" className="auto-lamp-letter">{letter}</text>}
          </g>
        )
      })}
      <title>{label}</title>
    </g>
  )
}

function Junction({ env, s }) {
  const queue = (n, dir) => {
    const shown = Math.min(Math.round(n), 6)
    return Array.from({ length: shown }, (_, i) => (dir === 'ns' ? <rect key={i} x="222" y={108 - i * 30 - 24} width="22" height="26" rx="5" className="auto-car" /> : <rect key={i} x={188 - i * 34 - 28} y="142" width="28" height="22" rx="5" className="auto-car auto-car-b" />))
  }
  const nsState = s.a.ns_light?.state ?? 'red'
  const ewState = s.a.ew_light?.state ?? 'red'
  const walking = s.a.walk?.state === 'walk'
  return (
    <svg viewBox="0 0 480 300" className="auto-svg" aria-hidden="true" focusable="false">
      <rect width="480" height="300" className="auto-ground" />
      <rect x="0" y="120" width="480" height="60" className="auto-road" />
      <rect x="210" y="0" width="60" height="300" className="auto-road" />
      <line x1="0" y1="150" x2="206" y2="150" className="auto-dash" /><line x1="274" y1="150" x2="480" y2="150" className="auto-dash" />
      <line x1="240" y1="0" x2="240" y2="116" className="auto-dash" /><line x1="240" y1="184" x2="240" y2="300" className="auto-dash" />
      {/* the zebra crossing on the south road */}
      {[216, 226, 236, 246, 256].map((x) => <rect key={x} x={x} y="198" width="6" height="30" className={walking ? 'auto-zebra is-walk' : 'auto-zebra'} />)}
      {queue(s.v.cars_ns ?? 0, 'ns')}
      {queue(s.v.cars_ew ?? 0, 'ew')}
      {(s.v.cars_ns ?? 0) > 6 && <text x="233" y="30" textAnchor="middle" className="auto-more">+{Math.round(s.v.cars_ns - 6)}</text>}
      {(s.v.cars_ew ?? 0) > 6 && <text x="30" y="136" textAnchor="middle" className="auto-more">+{Math.round(s.v.cars_ew - 6)}</text>}
      {env.actIndex.ns_light !== undefined && <Light x={196} y={34} state={nsState} label={`ns_light ${nsState}`} />}
      {env.actIndex.ew_light !== undefined && <Light x={296} y={196} state={ewState} label={`ew_light ${ewState}`} />}
      {env.actIndex.walk !== undefined && (
        <g transform="translate(300 236)">
          <rect x="-14" y="-4" width="28" height="36" rx="6" className="auto-pole" />
          <text textAnchor="middle" y="22" className={walking ? 'auto-walk is-walk' : 'auto-walk'}>{walking ? '🚶' : '✋'}</text>
        </g>
      )}
      {(s.v.ped_wait ?? 0) > 0.5 && <g transform="translate(206 246)"><circle cy="-14" r="6" className="auto-person" /><rect x="-5" y="-8" width="10" height="20" rx="4" className="auto-person" /></g>}
    </svg>
  )
}

function DoorScene({ env, s }) {
  const open = clamp((s.v.door_pos ?? 0) / (env.vars.door_pos?.max || 100), 0, 1)
  const gap = open * 90
  const person = (s.v.person ?? 0) > 0.5
  const motor = s.a.door_motor?.state ?? 'stop'
  return (
    <svg viewBox="0 0 480 300" className="auto-svg" aria-hidden="true" focusable="false">
      <rect width="480" height="300" className="auto-ground" />
      <rect x="60" y="40" width="360" height="200" className="auto-wall" />
      <rect x="150" y="80" width="180" height="160" className="auto-doorway" />
      <rect x={150} y="80" width={90 - gap / 2 + 0} height="160" className="auto-panel" style={{ transform: `translateX(0)` }} />
      <rect x={330 - (90 - gap / 2)} y="80" width={90 - gap / 2} height="160" className="auto-panel" />
      <rect x="140" y="52" width="200" height="22" rx="5" className="auto-motor" />
      <text x="240" y="68" textAnchor="middle" className="auto-motor-text">{motor === 'open' ? '◀ ▶' : motor === 'close' ? '▶ ◀' : '■'}</text>
      <line x1="150" y1="200" x2="330" y2="200" className={person ? 'auto-beam is-broken' : 'auto-beam'} />
      <rect x="0" y="240" width="480" height="60" className="auto-floor" />
      {person && <g transform="translate(240 236)"><circle cy="-58" r="10" className="auto-person" /><rect x="-9" y="-48" width="18" height="40" rx="7" className="auto-person" /><rect x="-9" y="-10" width="7" height="22" className="auto-person" /><rect x="2" y="-10" width="7" height="22" className="auto-person" /></g>}
      {on(s, 'buzzer') && <g className="auto-waves"><path d="M392 60 q 14 10 0 20" /><path d="M404 52 q 22 18 0 36" /></g>}
      {env.actIndex.buzzer !== undefined && <circle cx="384" cy="70" r="8" className={on(s, 'buzzer') ? 'auto-buzzer is-on' : 'auto-buzzer'} />}
    </svg>
  )
}

function AlarmScene({ env, s }) {
  const open = (s.v.door_open ?? 0) > 0.5
  const armed = (s.v.armed ?? 0) > 0.5
  const siren = on(s, 'siren') || on(s, 'alarm')
  const intruder = (s.v.intruder ?? 0) > 0.5
  return (
    <svg viewBox="0 0 480 300" className="auto-svg" aria-hidden="true" focusable="false">
      <Sky env={env} s={s} w={480} h={300} />
      <rect x="0" y="236" width="480" height="64" className="auto-grass" />
      <polygon points="90,110 240,40 390,110" className="auto-roof" />
      <rect x="110" y="110" width="260" height="126" className="auto-wall" />
      <rect x="130" y="140" width="64" height="50" className={on(s, 'lamp') ? 'auto-window is-lit' : 'auto-window'} />
      <rect x="205" y="130" width="56" height="106" className="auto-doorway" />
      <rect x="205" y="130" width="56" height="106" className={open ? 'auto-door-panel is-open' : 'auto-door-panel'} style={open ? { transform: 'skewY(-10deg) scaleX(0.4)', transformOrigin: '205px 236px' } : undefined} />
      <rect x="212" y="112" width="42" height="14" rx="4" className="auto-sensor" /><circle cx="233" cy="119" r="3.5" className={open ? 'auto-sensor-led is-on' : 'auto-sensor-led'} />
      <rect x="290" y="140" width="62" height="44" rx="6" className="auto-panel-box" />
      <circle cx="306" cy="162" r="8" className={armed ? 'auto-armed is-on' : 'auto-armed'} />
      <text x="328" y="166" textAnchor="middle" className="auto-armed-text">{armed ? 'ON' : 'OFF'}</text>
      {env.actIndex.siren !== undefined || env.actIndex.alarm !== undefined ? <g><rect x="228" y="52" width="24" height="16" rx="4" className={siren ? 'auto-siren is-on' : 'auto-siren'} />{siren && <g className="auto-waves"><path d="M262 54 q 14 6 0 14" /><path d="M272 48 q 22 12 0 26" /><path d="M218 54 q -14 6 0 14" /><path d="M208 48 q -22 12 0 26" /></g>}</g> : null}
      {intruder && <g transform="translate(150 236)"><circle cy="-60" r="10" className="auto-person is-dark" /><rect x="-10" y="-50" width="20" height="42" rx="8" className="auto-person is-dark" /></g>}
    </svg>
  )
}

/** The picture for an environment's `scene`. `state` is stateOf(env, frame). */
export default function AutoScene({ env, state, label }) {
  const uid = useId().replace(/:/g, '')
  const scene = env.scene ?? 'greenhouse'
  return (
    <figure className={`auto-scene auto-scene-${scene}`} aria-label={label}>
      {scene === 'junction' ? <Junction env={env} s={state} /> : scene === 'door' ? <DoorScene env={env} s={state} /> : scene === 'alarm' ? <AlarmScene env={env} s={state} /> : <Greenhouse env={env} s={state} uid={uid} />}
    </figure>
  )
}
