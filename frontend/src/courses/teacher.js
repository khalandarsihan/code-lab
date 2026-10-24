// Searching and sorting the student table of a class. Plain functions.
import { parseServerDate } from './format.js'

export const SORTS = [
  { id: 'name', label: 'Name', labelKey: 'teacherHome.sortName' },
  { id: 'completion', label: 'Completion (highest first)', labelKey: 'teacherHome.sortCompletion' },
  { id: 'active', label: 'Last active (latest first)', labelKey: 'teacherHome.sortActive' },
]

/** Students whose name or email contains every word of the query. */
export function filterStudents(students, query) {
  const words = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  return students.filter((s) => {
    const hay = `${s.fullName} ${s.user}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}

const byName = (a, b) => a.fullName.localeCompare(b.fullName, undefined, { sensitivity: 'base' })
const time = (s) => parseServerDate(s.lastActive)?.getTime() ?? -Infinity

/** A sorted copy. Ties fall back to the name so the order never jumps around. Students who were never active go last. */
export function sortStudents(students, sort) {
  const list = [...students]
  if (sort === 'completion') return list.sort((a, b) => b.completionPercent - a.completionPercent || byName(a, b))
  if (sort === 'active') return list.sort((a, b) => time(b) - time(a) || byName(a, b))
  return list.sort(byName)
}

/** Parses the code of a web attempt ({ html, css, js } as JSON text); anything else is a single block. */
export function codeBlocks(runtime, code) {
  if (runtime === 'web') {
    try {
      const parsed = JSON.parse(code)
      if (parsed && typeof parsed === 'object') {
        return ['html', 'css', 'js'].filter((k) => parsed[k]).map((k) => ({ label: k.toUpperCase(), text: String(parsed[k]) }))
      }
    } catch {
      /* not JSON: show it as it is */
    }
  }
  return [{ label: runtime === 'sql' ? 'SQL' : runtime === 'web' ? 'Code' : 'Python', text: code }] // names of languages: not translated
}
