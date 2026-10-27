import { COLOURS } from '../checkers/ml/dataset.js'

/**
 * A little picture for an example item: a plain shape or a piece of fruit, drawn from scratch as SVG (no photos, no outside artwork,
 * nothing that looks like a real person). The colour is one of the named colours of ml.css; the size is 1 to 5.
 * It is decoration: the item's caption is always written next to it, so nothing depends on seeing the picture or its colour.
 */
export default function MlShape({ shape = 'circle', colour = 'blue', size = 3, className = '' }) {
  const fill = COLOURS.includes(colour) ? `ml-fill-${colour}` : 'ml-fill-blue'
  const k = 0.55 + size * 0.09 // 1 -> 0.64, 5 -> 1.0
  return (
    <svg className={`ml-shape ${className}`.trim()} viewBox="0 0 64 64" width="56" height="56" aria-hidden="true" focusable="false">
      <g transform={`translate(32 34) scale(${k}) translate(-32 -32)`} className={`ml-art ${fill}`}>
        <Art shape={shape} />
      </g>
    </svg>
  )
}

function Art({ shape }) {
  switch (shape) {
    case 'square': return <rect x="10" y="10" width="44" height="44" rx="6" />
    case 'triangle': return <path d="M32 8 L58 54 H6 Z" strokeLinejoin="round" />
    case 'diamond': return <path d="M32 6 L58 32 L32 58 L6 32 Z" strokeLinejoin="round" />
    case 'hexagon': return <path d="M32 6 L55 19 V45 L32 58 L9 45 V19 Z" strokeLinejoin="round" />
    case 'star': return <path d="M32 6 L39 25 L59 25 L43 37 L49 57 L32 45 L15 57 L21 37 L5 25 L25 25 Z" strokeLinejoin="round" />
    case 'apple':
      return (
        <>
          <path d="M32 18 C20 10 6 18 8 36 C10 52 22 60 32 54 C42 60 54 52 56 36 C58 18 44 10 32 18 Z" />
          <path className="ml-stem" d="M32 18 Q32 10 36 6" fill="none" />
          <path className="ml-leaf" d="M36 10 Q46 4 50 12 Q42 16 36 10 Z" />
        </>
      )
    case 'banana': return <path d="M10 14 C10 40 28 56 54 50 C56 48 56 44 52 44 C32 44 22 32 22 12 C22 8 12 8 10 14 Z" strokeLinejoin="round" />
    case 'orange':
      return (
        <>
          <circle cx="32" cy="35" r="23" />
          <circle className="ml-stem" cx="32" cy="13" r="2.5" />
          <path className="ml-leaf" d="M34 12 Q44 6 48 14 Q40 18 34 12 Z" />
        </>
      )
    case 'pear': return <path d="M32 8 C26 8 24 16 26 22 C14 28 10 42 18 52 C26 60 38 60 46 52 C54 42 50 28 38 22 C40 16 38 8 32 8 Z" />
    case 'strawberry':
      return (
        <>
          <path d="M10 22 C10 14 54 14 54 22 C54 40 42 56 32 58 C22 56 10 40 10 22 Z" />
          <path className="ml-leaf" d="M20 16 L32 8 L44 16 L32 20 Z" />
          <g className="ml-seeds"><circle cx="22" cy="28" r="1.6" /><circle cx="32" cy="32" r="1.6" /><circle cx="42" cy="28" r="1.6" /><circle cx="27" cy="40" r="1.6" /><circle cx="37" cy="42" r="1.6" /></g>
        </>
      )
    case 'grapes':
      return (
        <>
          {[[22, 24], [34, 24], [46, 24], [28, 35], [40, 35], [34, 46]].map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="8" />)}
          <path className="ml-stem" d="M34 16 Q34 8 40 6" fill="none" />
        </>
      )
    case 'lemon': return <path d="M6 32 C6 20 18 12 32 12 C46 12 58 20 58 32 C58 44 46 52 32 52 C18 52 6 44 6 32 Z M6 32 L2 32 M58 32 L62 32" strokeLinejoin="round" />
    default: return <circle cx="32" cy="32" r="24" />
  }
}
