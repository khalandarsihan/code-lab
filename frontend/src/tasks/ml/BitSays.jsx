import Mascot from '../../mascot/Mascot.jsx'

/** Bit, the Code Lab robot, with a short line in a speech bubble. The line is real text (screen readers read it); Bit's picture is decoration. */
export default function BitSays({ mood = 'happy', children, live = false, className = '' }) {
  return (
    <div className={`ml-bit ${className}`.trim()}>
      <Mascot mood={mood} size={52} />
      <div className="ml-bit-bubble" {...(live ? { role: 'status', 'aria-live': 'polite' } : {})}>{children}</div>
    </div>
  )
}
