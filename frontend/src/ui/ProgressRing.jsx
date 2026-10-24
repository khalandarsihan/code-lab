import { cx } from './cx.js'

/** A ring showing 0-100. `label` is what a screen reader hears ("Python Basics, 40% complete"); the number inside is decorative. */
export default function ProgressRing({ value, size = 64, stroke = 7, label, showValue = true, className }) {
  const v = Math.max(0, Math.min(100, value ?? 0))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <span className={cx('ds-ring', className)} style={{ inlineSize: size, blockSize: size }} role="img" aria-label={label ?? `${v}% complete`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="ds-ring-track" />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} className="ds-ring-fill"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {showValue && <span className="ds-ring-value" aria-hidden="true">{v}%</span>}
    </span>
  )
}
