// Searching, filtering and sorting the course catalogue. Plain functions.

export const GRADES = [4, 5, 6, 7, 8, 9, 10, 11, 12]
// The order the categories are taught in; a category not listed goes last.
export const CATEGORY_ORDER = ['Computer Basics', 'Cyber Safety', 'Python', 'Web', 'Databases', 'Robotics', 'AI & Data', 'Second PUC']

/** "Grades 6-8" -> { min: 6, max: 8 }; "Grade 5" -> { min: 5, max: 5 }; numeric minGrade / maxGrade win; no number -> null. */
export function gradeRange(course) {
  const { minGrade, maxGrade } = course
  if (Number.isFinite(minGrade)) return { min: minGrade, max: Number.isFinite(maxGrade) ? maxGrade : minGrade }
  const nums = (course.gradeBand ?? '').match(/\d+/g)?.map(Number)
  return nums?.length ? { min: Math.min(...nums), max: Math.max(...nums) } : null
}

/** "6" -> 6 for a grade the dropdown offers; anything else (including '' and "all") -> null. */
export const parseGrade = (value) => (GRADES.includes(Number(value)) ? Number(value) : null)

export function coversGrade(course, grade) {
  const range = gradeRange(course)
  return Boolean(range) && range.min <= grade && grade <= range.max
}

const categoryRank = (c) => {
  const i = CATEGORY_ORDER.indexOf(c.category)
  return i < 0 ? CATEGORY_ORDER.length : i
}

/**
 * All grades: by first grade, then category group, then title.
 * One grade: by category group, then title. Returns a new array.
 */
export function sortCourses(courses, grade = null) {
  const min = (c) => gradeRange(c)?.min ?? Number.POSITIVE_INFINITY
  return [...courses].sort((a, b) => (grade ? 0 : min(a) - min(b)) || categoryRank(a) - categoryRank(b) || a.title.localeCompare(b.title))
}

/** Categories that exist, in the order they first appear, with how many courses each has. */
export function categoriesOf(courses) {
  const counts = new Map()
  for (const c of courses) counts.set(c.category, (counts.get(c.category) ?? 0) + 1)
  return [...counts.entries()].map(([name, count]) => ({ name, count }))
}

/** grade: a grade whose band must include it, or null for all. category: a category name or '' / null for all. query: words that must all appear in the title, description, category or grade band. */
export function filterCourses(courses, { category = '', query = '', grade = null } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return courses.filter((c) => {
    if (category && c.category !== category) return false
    if (grade && !coversGrade(c, grade)) return false
    const haystack = `${c.title} ${c.description} ${c.category} ${c.gradeBand}`.toLowerCase()
    return words.every((w) => haystack.includes(w))
  })
}
