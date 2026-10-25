import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LABELS, PART_TYPES, TERMINALS, numberOf, sortedParts } from '../checkers/circuit/index.js'
import { Live, Prompt, useAnnouncer } from '../common.jsx'
import CircuitBoard from '../circuit/CircuitBoard.jsx'
import { useCircuitEditor } from '../circuit/useCircuitEditor.js'
import '../circuit/circuit.css'

const TERM_WORD = { '+': 'plus', '-': 'minus', a: 'anode', k: 'cathode', 1: 'end1', 2: 'end2' }

/** The helpers that turn the model's names and codes into words in the page's language. */
export function useCircuitWords() {
  const { t } = useTranslation()
  const nameOf = (part) => `${t(`circuit.parts.${part.type}`, { defaultValue: LABELS[part.type] })} ${numberOf(part.id)}`
  const termOf = (part, term) => t(`circuit.term.${TERM_WORD[term]}`)
  const stateOf = (state) => (state ? t(`circuit.state.${state}`, { defaultValue: state }) : '')
  /** The sentence for one explanation from the solver (translated by its code, with the English sentence as the fallback). */
  const explainText = (item, circuit) => {
    const byId = new Map(circuit.parts.map((p) => [p.id, p]))
    const part = item.part ? byId.get(item.part) : null
    const params = { ...item.params, name: part ? nameOf(part) : '' }
    if (item.code === 'off_switch_open') {
      params.what = (item.params.switches ?? []).map((id, i) => t(item.params.kinds?.[i] === 'button' ? 'circuit.buttonUp' : 'circuit.switchOpen', { name: nameOf(byId.get(id) ?? { type: 'switch', id }) })).join(t('circuit.and'))
    }
    return t(`circuit.explain.${item.code}`, { ...params, defaultValue: item.text })
  }
  return { t, nameOf, termOf, stateOf, explainText }
}

/**
 * circuit: build a circuit on a breadboard-style picture and watch it work. Pointer: click a part in the tray (it is placed for
 * you), drag it, click one terminal and then another to join them. Keyboard and screen readers: the same things with lists and
 * buttons. The solver runs here for practice; Check is judged by the shared checker (here in the demo, on the server otherwise),
 * which tries each situation of the task's table.
 */
export default function CircuitWorkspace({ spec, answer, onChange, feedback }) {
  const words = useCircuitWords()
  const { t, nameOf, termOf, stateOf, explainText } = words
  const announcer = useAnnouncer()
  const editor = useCircuitEditor({ spec, answer, onChange })
  const { circuit, shown, inputs, solved } = editor
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const id = useId()
  const parts = useMemo(() => sortedParts(circuit), [circuit])
  const terminalRefs = useMemo(() => parts.flatMap((p) => TERMINALS[p.type].map((term) => ({ ref: `${p.id}.${term}`, label: `${nameOf(p)}, ${termOf(p, term)}` }))), [parts]) // eslint-disable-line react-hooks/exhaustive-deps
  const labelOf = (ref) => terminalRefs.find((r) => r.ref === ref)?.label ?? ref
  const say = announcer.say

  const selectedPart = editor.selected?.kind === 'part' ? circuit.parts.find((p) => p.id === editor.selected.id) : null
  const selectedLocked = selectedPart ? editor.fixedIds.has(selectedPart.id) : false

  const add = (type) => {
    const part = editor.addPart(type)
    if (part) say(t('circuit.say.added', { name: nameOf(part) }))
  }
  const tell = (how, a, b) => say(how === 'ok' ? t('circuit.say.connected', { a: labelOf(a), b: labelOf(b) }) : how === 'twice' ? t('circuit.say.twice') : t('circuit.say.same'))
  const connectFromLists = () => {
    if (!from || !to) return say(t('circuit.say.pickBoth'))
    tell(editor.connect(from, to), from, to)
    setTo('')
  }
  const removeSelected = () => {
    if (!editor.selected) return say(t('circuit.say.nothingSelected'))
    if (selectedLocked) return say(t('circuit.say.locked'))
    const label = editor.selected.kind === 'part' ? nameOf(selectedPart) : t('circuit.wire')
    if (editor.removeSelected()) say(t('circuit.say.removed', { name: label }))
  }
  const onBoardKey = (e) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && e.target === e.currentTarget) { e.preventDefault(); removeSelected() }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? editor.redo : editor.undo)() }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); editor.redo() }
    else if (e.key === 'Escape') editor.setPending(null)
  }

  const trayTypes = PART_TYPES.filter((type) => (spec.parts?.[type] ?? 0) > 0)
  const switches = parts.filter((p) => p.type === 'switch')
  const buttons = parts.filter((p) => p.type === 'button')
  const hasSensor = parts.some((p) => p.type === 'sensor')
  const lightNow = inputs.light ?? 50
  const closedNow = (p) => (typeof inputs[p.id] === 'boolean' ? inputs[p.id] : p.closed === true)
  const hold = (p, on) => editor.setInput(p.id, on)

  return (
    <div className="task-body circuit-ws">
      <Prompt text={spec.prompt} />
      <p className="note-info circuit-safety">{t('circuit.safety')}</p>

      <section className="circuit-boardbox" aria-label={t('circuit.boardTitle')}>
        <div className="circuit-toolbar" role="toolbar" aria-label={t('circuit.toolbar')}>
          <button type="button" className="btn btn-small" onClick={() => { if (editor.undo()) say(t('circuit.say.undone')) }} disabled={!editor.canUndo}>{t('circuit.undo')}</button>
          <button type="button" className="btn btn-small" onClick={() => { if (editor.redo()) say(t('circuit.say.redone')) }} disabled={!editor.canRedo}>{t('circuit.redo')}</button>
          <button type="button" className="btn btn-small" onClick={removeSelected} disabled={!editor.selected || selectedLocked}>{t('circuit.removeSelected')}</button>
          {editor.pending && <span className="circuit-pending" role="status">{t('circuit.pending', { terminal: labelOf(editor.pending) })} <button type="button" className="btn btn-small" onClick={() => editor.setPending(null)}>{t('circuit.cancel')}</button></span>}
        </div>
        <div className="circuit-board-wrap" tabIndex={0} onKeyDown={onBoardKey} aria-label={t('circuit.boardHelp')}>
          <CircuitBoard circuit={shown} solved={solved} editor={editor} />
        </div>
        <p className="circuit-hint">{t('circuit.hint')}</p>
      </section>

      <div className="circuit-columns">
        <section className="circuit-tray" aria-label={t('circuit.trayTitle')}>
          <h3>{t('circuit.trayTitle')}</h3>
          <div className="circuit-tray-buttons">
            {trayTypes.map((type) => {
              const n = editor.left(type)
              return (
                <button key={type} type="button" className="btn" disabled={n === 0} onClick={() => add(type)} aria-label={t('circuit.addPart', { part: t(`circuit.parts.${type}`), left: n })}>
                  <span aria-hidden="true">＋</span> {t(`circuit.parts.${type}`)} <span className="muted">({n})</span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="circuit-props" aria-label={t('circuit.propsTitle')}>
          <h3>{t('circuit.propsTitle')}</h3>
          {!selectedPart && editor.selected?.kind !== 'wire' && <p className="muted">{t('circuit.nothingSelected')}</p>}
          {editor.selected?.kind === 'wire' && <p>{t('circuit.wireSelected', { a: labelOf(circuit.wires[editor.selected.id]?.a), b: labelOf(circuit.wires[editor.selected.id]?.b) })}</p>}
          {selectedPart && (
            <div className="circuit-props-body">
              <p><strong>{nameOf(selectedPart)}</strong>{selectedLocked && <> — {t('circuit.locked')}</>}</p>
              {selectedPart.type === 'battery' && !selectedLocked && (
                <label>{t('circuit.voltage')} <select value={selectedPart.volts} onChange={(e) => editor.setProp(selectedPart.id, { volts: Number(e.target.value) })}>{editor.batteryVolts.map((v) => <option key={v} value={v}>{v} V</option>)}</select></label>
              )}
              {selectedPart.type === 'resistor' && (
                <label>{t('circuit.resistance')} <select value={selectedPart.ohms} onChange={(e) => editor.setProp(selectedPart.id, { ohms: Number(e.target.value) })}>{editor.resistorOhms.map((v) => <option key={v} value={v}>{v >= 1000 ? `${v / 1000} kΩ` : `${v} Ω`}</option>)}</select></label>
              )}
            </div>
          )}
        </section>
      </div>

      <section className="circuit-try" aria-label={t('circuit.tryTitle')}>
        <h3>{t('circuit.tryTitle')}</h3>
        {switches.length + buttons.length === 0 && !hasSensor && spec.situations?.length === 0 && <p className="muted">{t('circuit.nothingToTry')}</p>}
        <div className="circuit-controls">
          {switches.map((p) => (
            <button key={p.id} type="button" className="btn" aria-pressed={closedNow(p)} onClick={() => { editor.setInput(p.id, !closedNow(p)); say(t(closedNow(p) ? 'circuit.say.opened' : 'circuit.say.closed', { name: nameOf(p) })) }}>
              {nameOf(p)}: {closedNow(p) ? t('circuit.state.closed') : t('circuit.state.open')}
            </button>
          ))}
          {buttons.map((p) => (
            <button key={p.id} type="button" className="btn" aria-pressed={inputs[p.id] === true} aria-label={t('circuit.holdButton', { name: nameOf(p) })}
              onPointerDown={() => hold(p, true)} onPointerUp={() => hold(p, false)} onPointerLeave={() => inputs[p.id] && hold(p, false)} onBlur={() => inputs[p.id] && hold(p, false)}
              onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); hold(p, true) } }}
              onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold(p, false) } }}>
              {nameOf(p)}: {inputs[p.id] ? t('circuit.state.pressed') : t('circuit.holdIt')}
            </button>
          ))}
          {hasSensor && (
            <label className="circuit-light">{t('circuit.light')}
              <input type="range" min="0" max="100" step="5" value={lightNow} onChange={(e) => editor.setInput('light', Number(e.target.value))} aria-valuetext={t('circuit.lightValue', { level: lightNow })} />
              <span aria-hidden="true">{lightNow}</span>
            </label>
          )}
        </div>
        {spec.situations?.length > 0 && (
          <div className="circuit-situations">
            <span id={`${id}-sit`} className="circuit-label">{t('circuit.situations')}</span>
            <div role="group" aria-labelledby={`${id}-sit`}>
              {spec.situations.map((s, i) => (
                <button key={i} type="button" className="btn btn-small" onClick={() => { editor.setInputs({ ...Object.fromEntries(Object.entries(inputs).filter(([k]) => k === 'light')), ...s.inputs }); say(t('circuit.say.situation', { label: s.label })) }}>{s.label}</button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="circuit-says" aria-label={t('circuit.saysTitle')}>
        <h3>{t('circuit.saysTitle')}</h3>
        <div role="status" aria-live="polite">
          <ul>
            {(solved?.explain ?? []).map((item, i) => (
              <li key={`${item.code}-${item.part}-${i}`} className={`says-${item.tone}`}>
                <span className="says-mark" aria-hidden="true">{{ good: '✓', bad: '✗', warn: '!', info: '•' }[item.tone]}</span> {explainText(item, circuit)}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="circuit-lists">
        <details>
          <summary>{t('circuit.connectLists')}</summary>
          <div className="circuit-connect">
            <label>{t('circuit.from')}<select value={from} onChange={(e) => setFrom(e.target.value)}><option value="">{t('circuit.choose')}</option>{terminalRefs.map((r) => <option key={r.ref} value={r.ref}>{r.label}</option>)}</select></label>
            <label>{t('circuit.to')}<select value={to} onChange={(e) => setTo(e.target.value)}><option value="">{t('circuit.choose')}</option>{terminalRefs.filter((r) => r.ref !== from).map((r) => <option key={r.ref} value={r.ref}>{r.label}</option>)}</select></label>
            <button type="button" className="btn btn-primary" onClick={connectFromLists}>{t('circuit.connect')}</button>
          </div>
          <h4>{t('circuit.wiresTitle', { count: circuit.wires.length })}</h4>
          {circuit.wires.length === 0 ? <p className="muted">{t('circuit.noWires')}</p> : (
            <ul className="circuit-wirelist">
              {circuit.wires.map((w, i) => (
                <li key={`${w.a}|${w.b}`}>
                  {labelOf(w.a)} ↔ {labelOf(w.b)}{' '}
                  <button type="button" className="btn btn-small" onClick={() => { editor.setSelected({ kind: 'wire', id: i }); editor.removeSelected(); say(t('circuit.say.removed', { name: t('circuit.wire') })) }} aria-label={t('circuit.removeWire', { a: labelOf(w.a), b: labelOf(w.b) })}>{t('circuit.remove')}</button>
                </li>
              ))}
            </ul>
          )}
          <h4>{t('circuit.partsTitle', { count: parts.length })}</h4>
          <ul className="circuit-partlist">
            {parts.map((p) => {
              const r = solved?.parts?.[p.id]
              const detail = [p.type === 'battery' ? `${p.volts} V` : p.type === 'resistor' ? `${p.ohms} Ω` : '', r && ['led', 'bulb', 'buzzer', 'switch', 'button', 'fuse'].includes(p.type) ? stateOf(r.state) : ''].filter(Boolean).join(', ')
              return (
                <li key={p.id}>
                  <button type="button" className="btn btn-small" aria-pressed={selectedPart?.id === p.id} onClick={() => editor.setSelected({ kind: 'part', id: p.id })}>{nameOf(p)}</button>
                  {detail && <> ({detail})</>}
                </li>
              )
            })}
          </ul>
        </details>
      </section>

      {feedback?.stage === 'invalid' && <ul className="robot-errors" role="alert">{feedback.problems.map((p, i) => <li key={i}>{t(`circuit.problem.${/^this task allows/.test(p) ? 'tooMany' : /fixed part/.test(p) ? 'fixed' : /no circuit/.test(p) ? 'none' : 'other'}`, { defaultValue: p })}</li>)}</ul>}
      {feedback?.stage === 'ran' && (
        <section className="circuit-feedback" aria-label={t('circuit.feedbackTitle')}>
          <h3>{t('circuit.feedbackTitle')}</h3>
          <ul className="circuit-results">
            {feedback.states.map((s, i) => (
              <li key={i}>
                <strong><span aria-hidden="true">{s.ok ? '✓' : '✗'}</span><span className="sr-only">{s.ok ? t('tasks.common.correct') : t('tasks.common.notYet')}</span> {s.label}</strong>
                <ul>
                  {s.items.filter((it) => !it.ok).map((it, j) => (
                    <li key={j}>{it.code === 'no_short' ? t('circuit.fail.noShort') : it.code === 'none_burned' ? t('circuit.fail.noBurn') : it.code === 'missing_part' ? t('circuit.fail.missing', { parts: it.parts.join(', ') }) : <span lang="en" dir="ltr">{t('circuit.fail.expected', { text: it.text })}</span>}</li>
                  ))}
                  {s.ok && <li>{t('circuit.fail.allGood')}</li>}
                </ul>
              </li>
            ))}
            {feedback.rules.map((r, i) => (
              <li key={`r${i}`}><strong><span aria-hidden="true">{r.ok ? '✓' : '✗'}</span> <span lang="en" dir="ltr">{r.text}</span></strong></li>
            ))}
          </ul>
        </section>
      )}
      <Live message={announcer.message} visible={false} />
    </div>
  )
}
