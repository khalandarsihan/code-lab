// Searching, filtering and grouping the course catalogue. Plain functions.
import { plainT } from '../i18n/plain.js'

/** "Grades 6-8" -> 6 (so bands sort by where they start); no number -> last. */
export function bandOrder(band) {
  const n = /\d+/.exec(band ?? '')
  return n ? Number(n[0]) : Number.POSITIVE_INFINITY
}

export const bandLabel = (band, t = plainT) => band || t('courses.otherCourses')

/** [{ band, label, courses }] sorted by grade band, courses keep their own order inside each band. */
export function groupByGradeBand(courses, t = plainT) {
  const groups = new Map()
  for (const c of courses) {
    const key = c.gradeBand ?? ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(c)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => bandOrder(a) - bandOrder(b) || a.localeCompare(b))
    .map(([band, list]) => ({ band, label: bandLabel(band, t), courses: list }))
}

/** Categories that exist, in the order they first appear, with how many courses each has. */
export function categoriesOf(courses) {
  const counts = new Map()
  for (const c of courses) counts.set(c.category, (counts.get(c.category) ?? 0) + 1)
  return [...counts.entries()].map(([name, count]) => ({ name, count }))
}

/** category: a category name or '' / null for all. query: words that must all appear in the title, description, category or grade band. */
export function filterCourses(courses, { category = '', query = '' } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return courses.filter((c) => {
    if (category && c.category !== category) return false
    const haystack = `${c.title} ${c.description} ${c.category} ${c.gradeBand}`.toLowerCase()
    return words.every((w) => haystack.includes(w))
  })
}
