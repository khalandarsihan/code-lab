// hotspot: mark the suspicious parts of a mock message or web page. The scenario is plain text segments;
// nothing is loaded and no link is real. spec: { prompt?, kind, segments: [{ id, text, part?, suspicious, reason }] }
// answer: { selected: [segment id, ...] }
import { ID, isNonEmptyText, isObject, looksLikeRealLink, onlyKeys, result, unique } from './util.js'

export const FIELDS = ['prompt', 'kind', 'segments']
export const KINDS = ['email', 'sms', 'chat', 'web', 'workshop']
export const PARTS = ['from', 'sender', 'subject', 'address', 'heading', 'body', 'message', 'link', 'button', 'footer', 'bench', 'floor', 'wall', 'robot']
const SEGMENT_FIELDS = ['id', 'text', 'part', 'suspicious', 'reason']

export const emptyAnswer = () => ({ selected: [] })
export const hasAnswer = (_spec, answer) => Array.isArray(answer?.selected) && answer.selected.length > 0

export function check(spec, answer) {
  const known = new Map(spec.segments.map((s) => [s.id, s]))
  const picked = new Set((Array.isArray(answer?.selected) ? answer.selected : []).filter((id) => known.has(id)))
  const suspicious = spec.segments.filter((s) => s.suspicious)
  const hits = suspicious.filter((s) => picked.has(s.id))
  const falseAlarms = [...picked].filter((id) => !known.get(id).suspicious)
  const passed = hits.length === suspicious.length && falseAlarms.length === 0
  const score = Math.max(0, (hits.length - falseAlarms.length) / suspicious.length)
  // Reasons only for the parts the student marked: a missed warning sign is counted, not explained, until they find it.
  const feedback = [...picked].map((id) => {
    const s = known.get(id)
    return { id, correct: Boolean(s.suspicious), reason: s.reason ?? '' }
  })
  return result(passed, score, { feedback, missed: suspicious.length - hits.length })
}

export function publicSpec(spec) {
  return {
    prompt: spec.prompt ?? '',
    kind: spec.kind,
    segments: spec.segments.map((s) => ({ id: s.id, text: s.text, ...(s.part ? { part: s.part } : {}) })),
  }
}

export function validateSpec(spec, solution) {
  const problems = []
  if (!isObject(spec)) return ['spec must be an object']
  onlyKeys(spec, FIELDS, 'spec', problems)
  if (!KINDS.includes(spec.kind)) problems.push(`spec.kind must be one of ${KINDS.join(', ')}`)
  const segments = spec.segments
  if (!Array.isArray(segments) || segments.length < 3 || segments.length > 40) return [...problems, 'spec.segments must have 3 to 40 segments']
  segments.forEach((s, i) => {
    const where = `segment ${i + 1}`
    if (!isObject(s)) return problems.push(`${where} must be an object`)
    onlyKeys(s, SEGMENT_FIELDS, where, problems)
    if (typeof s.id !== 'string' || !ID.test(s.id)) problems.push(`${where}: id must be letters, digits and dashes`)
    if (!isNonEmptyText(s.text)) problems.push(`${where}: text is required`)
    if (typeof s.suspicious !== 'boolean') problems.push(`${where}: suspicious must be true or false`)
    if (s.suspicious === true && !isNonEmptyText(s.reason)) problems.push(`${where}: a suspicious segment needs a reason (shown after Check)`)
    if (s.part !== undefined && !PARTS.includes(s.part)) problems.push(`${where}: part must be one of ${PARTS.join(', ')}`)
    // Safety: a mock never contains something that looks like a real address or number.
    if (looksLikeRealLink(`${s.text} ${s.reason ?? ''}`)) problems.push(`${where}: real-looking link in the text (use example.invalid style text such as "kricket-prize.example")`)
  })
  if (!unique(segments.map((s) => s?.id))) problems.push('duplicate segment id')
  const bad = segments.filter((s) => s?.suspicious === true).length
  if (bad < 1) problems.push('no segment is marked suspicious (missing correct answer)')
  if (bad === segments.length) problems.push('every segment is suspicious')
  void solution
  return problems
}

export const solutionFor = (spec) => ({ selected: spec.segments.filter((s) => s.suspicious).map((s) => s.id) })
