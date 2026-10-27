// A flowchart as a small spec: validation, an automatic layout, and a reading-order text alternative. The picture itself is
// drawn by tasks/FlowchartView.jsx (read-only SVG). Pure data: no imports besides util.js, shared with the marker.
//
//   figure = { type: "flowchart", title?: text, nodes: [{ id, type, text?, missing? }], edges: [{ from, to, label? }] }
//   type     start | end | process | input | decision
//   missing  a short tag such as "A": the box is drawn as "?" with this tag, for a fillblanks / sort task that asks what goes in it.
//            A missing box has NO text in the spec (the answer lives in the task's blanks, so nothing leaks).
//   edges    a decision has two (the first goes straight down, the second to the right); every other box has one; "end" has none.
import { ID, isNonEmptyText, isObject, onlyKeys } from './util.js'

export const NODE_TYPES = ['start', 'end', 'process', 'input', 'decision']
export const MAX_NODES = 14
const clone = (v) => JSON.parse(JSON.stringify(v))

export function validateFlowchart(fig, where = 'figure') {
  const problems = []
  const bad = (m) => problems.push(`${where}: ${m}`)
  if (!isObject(fig) || fig.type !== 'flowchart') return [`${where}: must be { type: "flowchart", nodes, edges }`]
  onlyKeys(fig, ['type', 'title', 'nodes', 'edges'], where, problems)
  if (fig.title !== undefined && !isNonEmptyText(fig.title)) bad('title must be text')
  const { nodes, edges } = fig
  if (!Array.isArray(nodes) || nodes.length < 2 || nodes.length > MAX_NODES) return [...problems, `${where}: needs 2 to ${MAX_NODES} nodes`]
  if (!Array.isArray(edges)) return [...problems, `${where}: edges must be a list`]
  const ids = new Set()
  for (const n of nodes) {
    if (!isObject(n)) { bad('a node must be an object'); continue }
    onlyKeys(n, ['id', 'type', 'text', 'missing'], `${where} node`, problems)
    if (typeof n.id !== 'string' || !ID.test(n.id)) bad(`node id "${n.id}" must be letters, digits and dashes`)
    if (ids.has(n.id)) bad(`duplicate node id "${n.id}"`)
    ids.add(n.id)
    if (!NODE_TYPES.includes(n.type)) bad(`node "${n.id}": type must be one of ${NODE_TYPES.join(', ')}`)
    if (n.missing !== undefined) {
      if (!isNonEmptyText(n.missing) || n.missing.length > 3) bad(`node "${n.id}": missing is a short tag such as "A"`)
      if (n.text !== undefined) bad(`node "${n.id}": a missing box must not carry its text (the answer would leak)`)
    } else if (!isNonEmptyText(n.text) || n.text.length > 60) bad(`node "${n.id}": text is required (60 characters at most)`)
  }
  if (nodes.filter((n) => n.type === 'start').length !== 1) bad('there must be exactly one start')
  if (!nodes.some((n) => n.type === 'end')) bad('there must be an end')
  const tags = nodes.filter((n) => n.missing !== undefined).map((n) => n.missing)
  if (new Set(tags).size !== tags.length) bad('missing tags must differ')
  const out = new Map(nodes.map((n) => [n.id, []]))
  for (const e of edges) {
    if (!isObject(e)) { bad('an edge must be an object'); continue }
    onlyKeys(e, ['from', 'to', 'label'], `${where} edge`, problems)
    if (!ids.has(e.from) || !ids.has(e.to)) { bad(`edge ${e.from} -> ${e.to} names an unknown node`); continue }
    if (e.label !== undefined && (!isNonEmptyText(e.label) || e.label.length > 14)) bad('an edge label is short text')
    out.get(e.from).push(e)
  }
  if (problems.length) return problems
  for (const n of nodes) {
    const k = out.get(n.id).length
    if (n.type === 'end' && k !== 0) bad(`the end "${n.id}" cannot have edges out`)
    else if (n.type === 'decision') {
      if (k !== 2) bad(`decision "${n.id}" needs exactly two edges out`)
      else if (out.get(n.id).some((e) => !e.label)) bad(`decision "${n.id}": both edges need a label (such as Yes and No)`)
    } else if (n.type !== 'end' && k !== 1) bad(`"${n.id}" needs exactly one edge out`)
  }
  // everything reachable from the start, and every path can finish
  const start = nodes.find((n) => n.type === 'start')
  const seen = new Set()
  const walk = (id) => { if (seen.has(id)) return; seen.add(id); for (const e of out.get(id)) walk(e.to) }
  walk(start.id)
  for (const n of nodes) if (!seen.has(n.id)) bad(`"${n.id}" cannot be reached from the start`)
  const canEnd = new Set(nodes.filter((n) => n.type === 'end').map((n) => n.id))
  for (let changed = true; changed; ) {
    changed = false
    for (const n of nodes) if (!canEnd.has(n.id) && out.get(n.id).some((e) => canEnd.has(e.to))) { canEnd.add(n.id); changed = true }
  }
  for (const n of nodes) if (!canEnd.has(n.id)) bad(`"${n.id}": no path from here reaches an end`)
  if (nodes.filter((n) => n.type === 'start').some((n) => edges.some((e) => e.to === n.id))) bad('nothing may lead back into the start')
  return problems
}

/** Public part of a figure: it is already free of answers (a missing box has no text), so it is copied as it is. */
export const publicFigure = (fig) => clone(fig)

// ---- layout ---------------------------------------------------------------------------------------------------------
export const BOX = { w: 176, h: 50, dw: 196, dh: 76, gapX: 54, gapY: 40, pad: 28, lane: 34 }

/**
 * Places the boxes. Returns { nodes: [{ id, x, y, w, h, lines[] ... }], edges: [{ from, to, label, path: [[x, y], ...], back }], width, height }.
 * The main line runs down the left; the second edge of a decision goes to the right. An edge that returns to an earlier box
 * (a loop) goes round the right-hand side.
 */
export function layoutFlowchart(fig) {
  const byId = new Map(fig.nodes.map((n) => [n.id, n]))
  const out = new Map(fig.nodes.map((n) => [n.id, fig.edges.filter((e) => e.from === n.id)]))
  const start = fig.nodes.find((n) => n.type === 'start')
  // depth-first walk: find back edges (to a box still on the walk)
  const state = new Map()
  const back = new Set()
  const order = []
  const visit = (id) => {
    state.set(id, 1)
    order.push(id)
    for (const e of out.get(id)) {
      if (state.get(e.to) === 1) back.add(e)
      else if (!state.has(e.to)) visit(e.to)
    }
    state.set(id, 2)
  }
  visit(start.id)
  // rank = longest path over forward edges
  const rank = new Map(order.map((id) => [id, 0]))
  for (let pass = 0; pass < order.length; pass++) {
    for (const id of order) for (const e of out.get(id)) if (!back.has(e)) rank.set(e.to, Math.max(rank.get(e.to), rank.get(id) + 1))
  }
  // columns: first edge keeps the column, a decision's second edge opens the next column
  const col = new Map([[start.id, 0]])
  const place = (id) => {
    const list = out.get(id).filter((e) => !back.has(e))
    list.forEach((e, i) => {
      if (col.has(e.to)) return
      col.set(e.to, col.get(id) + (i === 0 ? 0 : 1))
      place(e.to)
    })
  }
  place(start.id)
  for (const id of order) if (!col.has(id)) col.set(id, 0)
  // no two boxes in the same cell
  const taken = new Set()
  for (const id of [...order].sort((a, b) => rank.get(a) - rank.get(b))) {
    while (taken.has(`${rank.get(id)}:${col.get(id)}`)) col.set(id, col.get(id) + 1)
    taken.add(`${rank.get(id)}:${col.get(id)}`)
  }
  const maxCol = Math.max(...col.values())
  const maxRank = Math.max(...rank.values())
  const colW = BOX.dw + BOX.gapX
  const rowH = BOX.dh + BOX.gapY
  const nodes = order.map((id) => {
    const n = byId.get(id)
    const decision = n.type === 'decision'
    const w = decision ? BOX.dw : BOX.w
    const h = decision ? BOX.dh : BOX.h
    const cx = BOX.pad + BOX.dw / 2 + col.get(id) * colW
    const cy = BOX.pad + BOX.dh / 2 + rank.get(id) * rowH
    const text = n.missing !== undefined ? '?' : n.text
    return { ...n, cx, cy, x: cx - w / 2, y: cy - h / 2, w, h, lines: wrap(text, decision ? 20 : 24), tag: n.missing }
  })
  const pos = new Map(nodes.map((n) => [n.id, n]))
  const hasBack = back.size > 0
  const edges = fig.edges.map((e) => {
    const a = pos.get(e.from)
    const b = pos.get(e.to)
    const isBack = back.has(e)
    let path
    if (isBack) {
      const laneX = Math.max(a.x + a.w, b.x + b.w) + BOX.lane
      path = [[a.x + a.w, a.cy], [laneX, a.cy], [laneX, b.cy], [b.x + b.w, b.cy]]
    } else if (Math.abs(a.cx - b.cx) < 1) path = [[a.cx, a.y + a.h], [b.cx, b.y]]
    else if (b.cx > a.cx && a.type === 'decision' && out.get(a.id)[1] === e && rank.get(e.to) === rank.get(e.from)) path = [[a.x + a.w, a.cy], [b.x, b.cy]]
    else if (b.cx > a.cx && a.type === 'decision' && out.get(a.id)[1] === e) path = [[a.x + a.w, a.cy], [b.cx, a.cy], [b.cx, b.y]]
    else {
      const mid = a.y + a.h + BOX.gapY / 2
      path = [[a.cx, a.y + a.h], [a.cx, mid], [b.cx, mid], [b.cx, b.y]]
    }
    return { from: e.from, to: e.to, label: e.label, path, back: isBack }
  })
  const width = BOX.pad * 2 + BOX.dw + maxCol * colW + (hasBack ? BOX.lane + 8 : 0)
  const height = BOX.pad * 2 + BOX.dh + maxRank * rowH
  return { nodes, edges, width, height }
}

/** Wraps text into lines of about `width` characters (words are not split unless they are longer than a line). */
export function wrap(text, width) {
  const words = String(text).split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const w of words) {
    if (line && (line + ' ' + w).length > width) { lines.push(line); line = w } else line = line ? `${line} ${w}` : w
  }
  if (line) lines.push(line)
  return lines.slice(0, 3)
}

/**
 * The text alternative, in the order a person reads it: [{ step, id, type, text|missing, goes: [{ label?, step }] }].
 * Steps are numbered from 1 in layout reading order; `goes` names the step each arrow leads to.
 */
export function describeFlowchart(fig) {
  const { nodes } = layoutFlowchart(fig)
  const step = new Map(nodes.map((n, i) => [n.id, i + 1]))
  const byId = new Map(fig.nodes.map((n) => [n.id, n]))
  return nodes.map((n, i) => ({
    step: i + 1,
    id: n.id,
    type: n.type,
    ...(byId.get(n.id).missing !== undefined ? { missing: byId.get(n.id).missing } : { text: byId.get(n.id).text }),
    goes: fig.edges.filter((e) => e.from === n.id).map((e) => ({ ...(e.label ? { label: e.label } : {}), step: step.get(e.to) })),
  }))
}
