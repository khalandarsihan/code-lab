// How a test item's answer is held in the page and stored on the server.
//   multiple choice  the chosen option's position as text ("1"), or "" for none
//   python / sql     the program text
//   web              JSON text of {html, css, js}
// Plain functions, no React.

export const isMcq = (item) => item.type === 'mcq'

/** What the editor starts with for a code item. */
export function starterFor(item) {
  if (item.runtime === 'web') return { html: '', css: '', js: '', ...(typeof item.starter === 'object' ? item.starter : {}) }
  if (item.runtime === 'sql') return item.task.starter ?? (typeof item.starter === 'string' ? item.starter : '')
  return typeof item.starter === 'string' ? item.starter : ''
}

/** The value for the page from the text the server holds ('' = nothing saved yet). */
export function decodeAnswer(item, saved) {
  if (isMcq(item)) return saved ?? ''
  if (saved == null || saved === '') return starterFor(item)
  if (item.runtime === 'web') {
    try {
      const value = JSON.parse(saved)
      return value && typeof value === 'object' ? { html: '', css: '', js: '', ...value } : starterFor(item)
    } catch {
      return starterFor(item)
    }
  }
  return saved
}

/** The text to store for the value the page holds. */
export function encodeAnswer(item, value) {
  if (isMcq(item)) return value ?? ''
  return item.runtime === 'web' ? JSON.stringify(value) : value ?? ''
}

const sameCode = (a, b) => (typeof a === 'string' ? a === b : JSON.stringify(a) === JSON.stringify(b))

/** Has the student really answered? A code item untouched since the starter does not count. */
export function isAnswered(item, value) {
  if (isMcq(item)) return value !== '' && value != null
  if (value == null) return false
  if (typeof value === 'string') return value.trim() !== '' && !sameCode(value, starterFor(item))
  return Object.values(value).some((v) => String(v).trim() !== '') && !sameCode(value, starterFor(item))
}

/** 'current' wins visually; flagged and answered are separate facts (a flagged item can also be answered). */
export function navigatorState(item, value, flagged) {
  return { answered: isAnswered(item, value), flagged: Boolean(flagged) }
}

export function summarise(items, values, flags) {
  const answered = items.filter((i) => isAnswered(i, values[i.id])).length
  return {
    total: items.length,
    answered,
    unanswered: items.length - answered,
    flagged: items.filter((i) => flags.has(i.id)).length,
    unansweredNumbers: items.filter((i) => !isAnswered(i, values[i.id])).map((i) => i.sequence),
    flaggedNumbers: items.filter((i) => flags.has(i.id)).map((i) => i.sequence),
  }
}

/**
 * A lesson-shaped object for one code item, so the existing workspaces and runners can be used as they are.
 * SQL: the data-changing statements of the earlier tasks (`replay`) come first, as in a normal lesson.
 */
export function pseudoLesson(item) {
  const earlier = (item.replay ?? []).map((r, i) => ({ id: `replay-${i}`, replay: r, tests: [] }))
  return {
    id: item.lessonId,
    title: item.lessonTitle,
    runtime: item.runtime,
    database: item.database,
    story: '',
    starter: item.starter,
    tasks: [...earlier, { id: item.task.id, instruction: item.task.instruction, tests: item.task.tests }],
  }
}
export const taskIndexOf = (item) => (item.replay ?? []).length
