// How the parts are arranged, from the wiring alone (no solving): which parts are in SERIES (a chain, each pair joined at a
// junction where nothing else is attached) and which chains are in PARALLEL (they start and end at the same two junctions).
// Batteries are not part of a chain: they are what the chains hang from.
import { buildNets, sortedParts } from './model.js'
import { TERMINALS } from './parts.js'

export function analyse(circuit) {
  const parts = sortedParts(circuit).filter((p) => p.type !== 'battery')
  const all = sortedParts(circuit)
  const nets = buildNets(circuit)
  const typeOf = new Map(all.map((p) => [p.id, p.type]))
  const idOf = (ref) => ref.split('.')[0]

  // a junction: a net with exactly two terminals, of two different parts, neither a battery
  const junction = new Set()
  nets.groups.forEach((group, n) => {
    if (group.length === 2 && idOf(group[0]) !== idOf(group[1]) && group.every((r) => typeOf.get(idOf(r)) !== 'battery')) junction.add(n)
  })

  const parent = new Map(parts.map((p) => [p.id, p.id]))
  const find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x }
  for (const n of junction) parent.set(find(idOf(nets.groups[n][0])), find(idOf(nets.groups[n][1])))

  const byChain = new Map()
  for (const p of parts) {
    const root = find(p.id)
    if (!byChain.has(root)) byChain.set(root, [])
    byChain.get(root).push(p)
  }
  const chains = [...byChain.values()].map((members) => {
    const ends = new Set()
    for (const p of members) for (const t of TERMINALS[p.type]) { const n = nets.netOf(`${p.id}.${t}`); if (!junction.has(n)) ends.add(n) }
    return { ids: members.map((p) => p.id), types: members.map((p) => p.type), ends: ends.size === 2 ? [...ends].sort((a, b) => a - b) : null }
  })

  /** The most chains with a part of `type` that run between the same two junctions (1 = nothing in parallel). */
  const parallel = (type) => {
    const groups = new Map()
    for (const c of chains) {
      if (!c.ends || !c.types.includes(type)) continue
      const key = c.ends.join('-')
      groups.set(key, (groups.get(key) ?? 0) + 1)
    }
    return Math.max(0, ...groups.values())
  }
  const seriesLedResistor = chains.some((c) => c.types.includes('led') && c.types.includes('resistor'))
  return { chains, parallel, seriesLedResistor }
}
