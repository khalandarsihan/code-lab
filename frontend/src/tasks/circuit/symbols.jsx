import { MODEL, TERMINALS } from '../checkers/circuit/index.js'

// The parts as pictures, each in a 100 x 48 box with its terminals at (0, 24) and (100, 24). Meaning never depends on colour alone:
// every state also has a shape change (a lever that moves, a cross for burned, rays for light) and a word under the part.
const STROKE = 'var(--scene-ink)'
const LEAD = { stroke: STROKE, strokeWidth: 3, strokeLinecap: 'round' }

export function PartSymbol({ part, solved, uid }) {
  const r = solved?.parts?.[part.id]
  const state = r?.state
  const glow = r?.brightness ?? 0
  switch (part.type) {
    case 'battery':
      return (
        <g>
          <path d="M0 24H42M58 24H100" {...LEAD} />
          <path d="M42 8V40" stroke={STROKE} strokeWidth="4" />
          <path d="M56 14V34" stroke={STROKE} strokeWidth="8" />
          <text x="26" y="18" fontSize="14" fontWeight="800" textAnchor="middle" fill={STROKE}>+</text>
          <text x="74" y="18" fontSize="16" fontWeight="800" textAnchor="middle" fill={STROKE}>−</text>
        </g>
      )
    case 'resistor':
      return (
        <g>
          <path d="M0 24H22M78 24H100" {...LEAD} />
          <rect x="22" y="12" width="56" height="24" rx="3" fill="var(--scene-part)" stroke={STROKE} strokeWidth="3" />
        </g>
      )
    case 'led': {
      const burned = state === 'burned'
      return (
        <g>
          {glow > 0 && <circle cx="52" cy="24" r="34" fill="#fde047" opacity={0.25 + 0.6 * glow} filter={`url(#${uid}-blur)`} />}
          <path d="M0 24H34M70 24H100" {...LEAD} />
          <path d="M34 8L34 40L66 24Z" fill={glow > 0 ? '#facc15' : 'var(--scene-part)'} stroke={STROKE} strokeWidth="3" strokeLinejoin="round" />
          <path d="M68 8V40" stroke={STROKE} strokeWidth="4" />
          <path d="M44 6l8-6M54 8l8-6" stroke={STROKE} strokeWidth="2" strokeLinecap="round" />
          {burned && <path d="M30 6L72 42M72 6L30 42" stroke="#b91c1c" strokeWidth="5" strokeLinecap="round" />}
        </g>
      )
    }
    case 'switch': {
      const closed = state === 'closed'
      return (
        <g>
          <path d="M0 24H26M74 24H100" {...LEAD} />
          <circle cx="26" cy="24" r="4" fill={STROKE} /><circle cx="74" cy="24" r="4" fill={STROKE} />
          <path d={closed ? 'M26 24L74 24' : 'M26 24L66 6'} stroke={STROKE} strokeWidth="4" strokeLinecap="round" />
        </g>
      )
    }
    case 'button': {
      const pressed = state === 'pressed'
      return (
        <g>
          <path d="M0 24H26M74 24H100" {...LEAD} />
          <circle cx="26" cy="24" r="4" fill={STROKE} /><circle cx="74" cy="24" r="4" fill={STROKE} />
          <path d={pressed ? 'M26 20H74' : 'M26 12H74'} stroke={STROKE} strokeWidth="4" strokeLinecap="round" />
          <path d={pressed ? 'M50 20V6' : 'M50 12V0'} stroke={STROKE} strokeWidth="4" strokeLinecap="round" />
          <path d={pressed ? 'M38 6H62' : 'M38 0H62'} stroke={STROKE} strokeWidth="5" strokeLinecap="round" />
        </g>
      )
    }
    case 'buzzer': {
      const on = state === 'on'
      return (
        <g>
          <path d="M0 24H26M74 24H100" {...LEAD} />
          <circle cx="50" cy="24" r="22" fill="var(--scene-part)" stroke={STROKE} strokeWidth="3" />
          <path d="M38 19h6l8-6v22l-8-6h-6z" fill={on ? 'var(--scene-accent)' : 'var(--scene-part)'} stroke={STROKE} strokeWidth="2.5" strokeLinejoin="round" />
          {on && <path d="M58 18q5 6 0 12M63 14q9 10 0 20" fill="none" stroke="var(--scene-accent)" strokeWidth="3" strokeLinecap="round" />}
        </g>
      )
    }
    case 'bulb': {
      const burned = state === 'burned'
      return (
        <g>
          {glow > 0 && <circle cx="50" cy="24" r="36" fill="#fde047" opacity={0.2 + 0.65 * glow} filter={`url(#${uid}-blur)`} />}
          <path d="M0 24H28M72 24H100" {...LEAD} />
          <circle cx="50" cy="24" r="22" fill={glow > 0 ? '#fef08a' : 'var(--scene-part)'} stroke={STROKE} strokeWidth="3" />
          <path d="M35 9L65 39M65 9L35 39" stroke={burned ? '#b91c1c' : STROKE} strokeWidth={burned ? 5 : 2.5} strokeLinecap="round" />
        </g>
      )
    }
    case 'sensor': {
      const level = (r?.light ?? part.light ?? 50) / 100
      return (
        <g>
          <path d="M0 24H22M78 24H100" {...LEAD} />
          <circle cx="50" cy="26" r="24" fill="var(--scene-part)" stroke={STROKE} strokeWidth="3" />
          <rect x="30" y="18" width="40" height="16" rx="3" fill="var(--scene-part)" stroke={STROKE} strokeWidth="2.5" />
          <path d="M24 2l9 9M36 -2l6 12" stroke="#b45309" strokeWidth="3" strokeLinecap="round" opacity={0.25 + 0.75 * level} />
          <circle cx="70" cy="6" r={3 + 5 * level} fill="#fbbf24" stroke="#b45309" strokeWidth="2" />
        </g>
      )
    }
    case 'fuse': {
      const blown = state === 'blown'
      return (
        <g>
          <path d="M0 24H22M78 24H100" {...LEAD} />
          <rect x="22" y="14" width="56" height="20" rx="10" fill="var(--scene-part)" stroke={STROKE} strokeWidth="3" />
          <path d={blown ? 'M30 24H44M56 24H70' : 'M30 24H70'} stroke={STROKE} strokeWidth="2.5" />
          {blown && <path d="M46 14L54 34" stroke="#b91c1c" strokeWidth="4" strokeLinecap="round" />}
        </g>
      )
    }
    default:
      return <rect x="20" y="10" width="60" height="28" fill="var(--scene-part)" stroke={STROKE} />
  }
}

/** The text under a part: its value and, for lamps and buzzers, what it is doing. */
export function partCaption(part) {
  if (part.type === 'battery') return `${part.volts} V`
  if (part.type === 'resistor') return part.ohms >= 1000 ? `${part.ohms / 1000} kΩ` : `${part.ohms} Ω`
  return ''
}

export const STATE_WORD = { off: 'off', lit: 'lit', bright: 'bright', burned: 'burned', on: 'on', blown: 'blown', open: 'open', closed: 'closed', pressed: 'pressed', released: 'up', idle: '', ok: '' }
export { MODEL, TERMINALS }
