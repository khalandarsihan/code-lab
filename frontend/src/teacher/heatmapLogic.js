// Turning the heatmap answer into what the page draws. Plain functions (tested).

export const STATE_ORDER = ['not_started', 'attempted', 'passed_first', 'passed_later', 'stuck']

/** The look of each state. Colour is never alone: every state has its own glyph and its own pattern (see tests-teacher.css). */
export const STATE_META = {
  not_started: { glyph: '·', labelKey: 'heatmap.state.not_started' },
  attempted: { glyph: '◐', labelKey: 'heatmap.state.attempted' },
  passed_first: { glyph: '✓', labelKey: 'heatmap.state.passed_first' },
  passed_later: { glyph: '✓+', labelKey: 'heatmap.state.passed_later' },
  stuck: { glyph: '!', labelKey: 'heatmap.state.stuck' },
}

/** Columns to show: every task, or the tasks of one lesson. Returns [{ ...task, index }] where index is the position in the full list. */
export function visibleColumns(tasks, lesson) {
  return tasks.map((t, index) => ({ ...t, index })).filter((t) => !lesson || t.lesson === lesson)
}

/** Header groups for a lesson row above the task numbers: [{ lesson, title, span }]. */
export function lessonGroups(columns) {
  const groups = []
  for (const c of columns) {
    const last = groups[groups.length - 1]
    if (last && last.lesson === c.lesson) last.span++
    else groups.push({ lesson: c.lesson, title: c.lessonTitle, span: 1 })
  }
  return groups
}

const byName = (a, b) => a.fullName.localeCompare(b.fullName, undefined, { sensitivity: 'base' })

/** Rows to show: optionally only students with a stuck cell (among the visible columns), sorted by name or completion. */
export function visibleRows(students, columns, { onlyStuck = false, sort = 'name' } = {}) {
  const idx = columns.map((c) => c.index)
  const stuckIn = (s) => idx.filter((i) => s.cells[i][0] === 'stuck').length
  const doneIn = (s) => idx.filter((i) => s.cells[i][0] === 'passed_first' || s.cells[i][0] === 'passed_later').length
  const rows = students.map((s) => ({ ...s, stuckShown: stuckIn(s), doneShown: doneIn(s) })).filter((s) => !onlyStuck || s.stuckShown > 0)
  if (sort === 'completion') return rows.sort((a, b) => b.doneShown - a.doneShown || byName(a, b))
  if (sort === 'stuck') return rows.sort((a, b) => b.stuckShown - a.stuckShown || byName(a, b))
  return rows.sort(byName)
}

/** Seconds -> "45 s", "3 min", "1 h 5 min" (numbers are formatted by the caller for the language). */
export function splitSeconds(seconds) {
  const s = Math.max(0, Math.round(seconds ?? 0))
  return { hours: Math.floor(s / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 }
}
