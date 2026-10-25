import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { TERMINALS } from '../checkers/circuit/index.js'
import { BOARD_H, BOARD_W, PART_H, PART_W, terminalPos, wireFlows, wirePath } from './board.js'
import { PartSymbol, STATE_WORD, partCaption } from './symbols.jsx'

/**
 * The circuit as an SVG picture. With `editor` it can be used with the mouse or a finger: drag a part to move it, click a
 * terminal and then another terminal to join them with a wire, click a part or a wire to select it. (Everything the pointer can do
 * has a list-based twin in the workspace, so the board is never the only way.) Without `editor` it is a read-only picture.
 */
export default function CircuitBoard({ circuit, solved, editor = null, compact = false }) {
  const { t } = useTranslation()
  const uid = useId().replace(/:/g, '')
  const svg = useRef(null)
  const press = useRef(null)
  const flows = solved ? wireFlows(circuit, solved) : circuit.wires.map(() => 0)
  const partById = new Map(circuit.parts.map((p) => [p.id, p]))
  const posOf = (ref) => { const [id, term] = ref.split('.'); const p = partById.get(id); return p ? terminalPos(p, term) : { x: 0, y: 0 } }
  const faces = (ref) => { const [id, term] = ref.split('.'); const p = partById.get(id); return p && TERMINALS[p.type][0] === term ? -1 : 1 }

  const toBoard = (e) => {
    const box = svg.current.getBoundingClientRect()
    return { x: ((e.clientX - box.left) / box.width) * BOARD_W, y: ((e.clientY - box.top) / box.height) * BOARD_H }
  }
  const onPointerDown = (e, part) => {
    if (!editor) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const at = toBoard(e)
    press.current = { id: part.id, dx: at.x - part.x, dy: at.y - part.y, startX: e.clientX, startY: e.clientY, moved: false }
  }
  const onPointerMove = (e) => {
    const p = press.current
    if (!p || !editor) return
    if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < 5) return
    p.moved = true
    const at = toBoard(e)
    editor.moveTo(p.id, at.x - p.dx, at.y - p.dy)
  }
  const onPointerUp = (e, part) => {
    const p = press.current
    press.current = null
    if (!editor || !p) return
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    if (p.moved) editor.dropAt()
    else editor.setSelected({ kind: 'part', id: part.id })
  }

  const pickedPart = editor?.selected?.kind === 'part' ? editor.selected.id : null
  const pickedWire = editor?.selected?.kind === 'wire' ? editor.selected.id : null

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
      className={`circuit-board${compact ? ' is-compact' : ''}`}
      role="img"
      aria-label={t('circuit.board.label', { parts: circuit.parts.length, wires: circuit.wires.length })}
      onPointerDown={(e) => { if (editor && e.target === e.currentTarget) { editor.setSelected(null); editor.setPending(null) } }}
    >
      <defs>
        <filter id={`${uid}-blur`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9" /></filter>
        <pattern id={`${uid}-grid`} width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1.2" fill="var(--scene-grid)" /></pattern>
      </defs>
      <rect width={BOARD_W} height={BOARD_H} fill="var(--scene-floor)" />
      <rect width={BOARD_W} height={BOARD_H} fill={`url(#${uid}-grid)`} />

      {circuit.wires.map((w, i) => {
        const a = posOf(w.a)
        const b = posOf(w.b)
        const d = wirePath(a, b, faces(w.a), faces(w.b))
        const amps = flows[i]
        const live = Math.abs(amps) > 1e-4
        const fast = Math.abs(amps) > 0.1 ? 'is-fast' : Math.abs(amps) > 0.01 ? 'is-medium' : 'is-slow'
        const selected = pickedWire === i
        return (
          <g key={`${w.a}|${w.b}`} className={`circuit-wire${selected ? ' is-selected' : ''}`}>
            <path d={d} className="wire-base" fill="none" />
            {live && <path d={d} className={`wire-flow ${fast}${amps < 0 ? ' is-back' : ''}`} fill="none" />}
            {editor && <path d={d} className="wire-hit" fill="none" onPointerDown={(e) => { e.stopPropagation(); editor.setSelected({ kind: 'wire', id: i }) }} />}
          </g>
        )
      })}

      {circuit.parts.map((part) => {
        const r = solved?.parts?.[part.id]
        const word = r && STATE_WORD[r.state]
        const isSelected = pickedPart === part.id
        const locked = editor?.fixedIds?.has(part.id)
        return (
          <g key={part.id} transform={`translate(${part.x ?? 0}, ${part.y ?? 0})`} className={`circuit-part${isSelected ? ' is-selected' : ''}`}
            onPointerDown={(e) => { e.stopPropagation(); onPointerDown(e, part) }} onPointerMove={onPointerMove} onPointerUp={(e) => onPointerUp(e, part)}>
            <rect x="-6" y="-14" width={PART_W + 12} height={PART_H + 40} rx="10" className="part-frame" fill="transparent" />
            <PartSymbol part={part} solved={solved} uid={uid} />
            <text x={PART_W / 2} y={PART_H + 14} textAnchor="middle" className="part-name">{r?.name ?? part.id}{locked ? ' 🔒' : ''}</text>
            <text x={PART_W / 2} y={PART_H + 30} textAnchor="middle" className="part-value">{[partCaption(part), word].filter(Boolean).join(' · ')}</text>
            {TERMINALS[part.type].map((term) => {
              const ref = `${part.id}.${term}`
              const p = terminalPos({ ...part, x: 0, y: 0 }, term)
              const first = editor?.pending === ref
              return (
                <g key={term} data-ref={ref} className={`circuit-terminal${first ? ' is-first' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
                  <circle cx={p.x} cy={p.y} r="6" className="terminal-dot" />
                  {editor && <circle cx={p.x} cy={p.y} r="13" className="terminal-hit" onClick={(e) => { e.stopPropagation(); editor.clickTerminal(ref) }} />}
                </g>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}
