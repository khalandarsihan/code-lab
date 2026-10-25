import './mascot.css'

/**
 * Bit, the Code Lab robot. Drawn from scratch for this project (plain SVG shapes, no outside artwork).
 * Colours come from the theme tokens, so Bit looks right in light and dark.
 *
 * `mood` changes the face, the arms and a few small extras:
 *   happy (default) · wave (hello) · cheer (well done) · thinking (a question) · oops (try again, never scary) · sleepy (nothing here yet)
 * Bit is decoration by default (hidden from screen readers); pass `label` when Bit says something on its own.
 * Movement (blinking, bobbing, hopping) is switched off by the reduced-motion setting, see motion.css.
 */
export const MOODS = ['happy', 'wave', 'cheer', 'thinking', 'oops', 'sleepy']

const Eye = ({ cx, cy, look = [0, 0] }) => (
  <g className="mascot-eye">
    <circle cx={cx} cy={cy} r="6" className="mascot-eye-white" />
    <circle cx={cx + look[0]} cy={cy + look[1]} r="3.4" className="mascot-ink" />
    <circle cx={cx + look[0] + 1.2} cy={cy + look[1] - 1.2} r="1" className="mascot-glint" />
  </g>
)

const Sparkle = ({ x, y, s = 1, delay = 0 }) => (
  <path
    className="mascot-sparkle"
    style={{ animationDelay: `${delay}s`, transformOrigin: `${x}px ${y}px` }}
    d={`M${x} ${y - 7 * s} L${x + 2 * s} ${y - 2 * s} L${x + 7 * s} ${y} L${x + 2 * s} ${y + 2 * s} L${x} ${y + 7 * s} L${x - 2 * s} ${y + 2 * s} L${x - 7 * s} ${y} L${x - 2 * s} ${y - 2 * s} Z`}
  />
)

function Face({ mood }) {
  switch (mood) {
    case 'cheer':
      return (
        <>
          <path className="mascot-line" d="M38 46 Q44 38 50 46" />
          <path className="mascot-line" d="M70 46 Q76 38 82 46" />
          <path className="mascot-mouth-open" d="M48 54 Q60 71 72 54 Z" />
        </>
      )
    case 'thinking':
      return (
        <>
          <Eye cx={44} cy={46} look={[2.2, -2]} />
          <Eye cx={76} cy={46} look={[2.2, -2]} />
          <path className="mascot-line" d="M53 60 H66" />
        </>
      )
    case 'oops':
      return (
        <>
          <Eye cx={44} cy={47} />
          <Eye cx={76} cy={47} />
          <path className="mascot-line" d="M36 37 L51 41" />
          <path className="mascot-line" d="M84 37 L69 41" />
          <path className="mascot-line" d="M50 61 Q55 56 60 61 T70 61" />
        </>
      )
    case 'sleepy':
      return (
        <>
          <path className="mascot-line" d="M38 47 H50" />
          <path className="mascot-line" d="M70 47 H82" />
          <ellipse className="mascot-ink" cx="60" cy="60" rx="3.2" ry="3.6" />
        </>
      )
    default:
      return (
        <>
          <Eye cx={44} cy={46} />
          <Eye cx={76} cy={46} />
          <path className="mascot-line" d="M50 56 Q60 66 70 56" />
        </>
      )
  }
}

function Arms({ mood }) {
  const left = { happy: 'rest', wave: 'rest', cheer: 'up', thinking: 'rest', oops: 'rest', sleepy: 'rest' }[mood]
  const right = { happy: 'rest', wave: 'wave', cheer: 'up', thinking: 'chin', oops: 'rest', sleepy: 'rest' }[mood]
  const path = { rest: ['M34 82 Q22 90 24 102', 'M86 82 Q98 90 96 102'], up: ['M34 80 Q18 72 20 56', 'M86 80 Q102 72 100 56'], wave: [null, 'M86 80 Q104 72 102 54'], chin: [null, 'M86 84 Q92 70 74 66'] }
  return (
    <g className="mascot-arms" fill="none">
      <path className={`mascot-arm mascot-arm-l is-${left}`} d={path[left][0]} />
      <path className={`mascot-arm mascot-arm-r is-${right}`} d={path[right][1]} />
    </g>
  )
}

export default function Mascot({ mood = 'happy', size = 96, label, className = '' }) {
  const m = MOODS.includes(mood) ? mood : 'happy'
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true', focusable: 'false' }
  return (
    <svg className={`mascot is-${m} ${className}`.trim()} viewBox="0 0 120 124" width={size} height={(size * 124) / 120} {...a11y}>
      <ellipse className="mascot-shadow" cx="60" cy="116" rx="28" ry="5" />
      <g className="mascot-hop">
        <Arms mood={m} />
        {/* body */}
        <rect className="mascot-body" x="34" y="68" width="52" height="42" rx="14" />
        <rect className="mascot-face-plate" x="47" y="78" width="26" height="18" rx="8" />
        <circle className="mascot-led" cx="60" cy="87" r="3.6" />
        <rect className="mascot-body" x="42" y="106" width="12" height="8" rx="4" />
        <rect className="mascot-body" x="66" y="106" width="12" height="8" rx="4" />
        {/* head */}
        <g className="mascot-head">
          <line className="mascot-antenna-stem" x1="60" y1="20" x2="60" y2="9" />
          <circle className="mascot-antenna" cx="60" cy="7" r="5" />
          <rect className="mascot-body" x="14" y="38" width="8" height="18" rx="4" />
          <rect className="mascot-body" x="98" y="38" width="8" height="18" rx="4" />
          <rect className="mascot-body" x="20" y="20" width="80" height="58" rx="24" />
          <rect className="mascot-face-plate" x="28" y="28" width="64" height="42" rx="18" />
          <circle className="mascot-cheek" cx="37" cy="58" r="4.5" />
          <circle className="mascot-cheek" cx="83" cy="58" r="4.5" />
          <Face mood={m} />
        </g>
        {m === 'thinking' && (
          <g className="mascot-extras">
            <circle className="mascot-bubble" cx="98" cy="22" r="2.4" />
            <circle className="mascot-bubble" cx="104" cy="14" r="3.4" />
            <circle className="mascot-bubble" cx="113" cy="6" r="4.6" />
          </g>
        )}
        {m === 'oops' && <path className="mascot-drop" d="M92 28 Q97 36 92 40 Q87 36 92 28 Z" />}
        {m === 'sleepy' && (
          <g className="mascot-extras mascot-zzz">
            <path className="mascot-z" d="M92 30 h10 l-10 10 h10" />
            <path className="mascot-z" d="M104 14 h7 l-7 7 h7" />
          </g>
        )}
        {m === 'cheer' && (
          <g className="mascot-extras">
            <Sparkle x={12} y={30} s={1.1} />
            <Sparkle x={108} y={28} s={1.3} delay={0.25} />
            <Sparkle x={24} y={8} s={0.8} delay={0.5} />
            <Sparkle x={98} y={6} s={0.9} delay={0.12} />
          </g>
        )}
      </g>
    </svg>
  )
}
