// Learning paths: several courses that are levels of one subject (Python Beginner, Intermediate, Advanced).
// A course may carry `path` ("python"), `level` ("beginner" | "intermediate" | "advanced") and `recommendedPrerequisite` (a course slug).
// Levels are recommended, never enforced: nothing here locks anything. Plain functions; mirrors codelab/paths.py.

export const LEVELS = ['beginner', 'intermediate', 'advanced']
export const PATH_PATTERN = /^[a-z0-9][a-z0-9-]{0,59}$/

/** 0 for beginner, 1 intermediate, 2 advanced; unknown or missing sorts last. */
export const levelRank = (level) => {
  const i = LEVELS.indexOf(level)
  return i < 0 ? LEVELS.length : i
}

/** The courses on a path from beginner to advanced (ties keep their given order). */
export const levelsOf = (courses, path) => (path ? courses.filter((c) => c.path === path).sort((a, b) => levelRank(a.level) - levelRank(b.level)) : [])

/** { previous, next }: the neighbouring levels of a course on its path (null where there is none). */
export function neighbours(courses, slug) {
  const course = courses.find((c) => c.slug === slug)
  if (!course?.path) return { previous: null, next: null }
  const line = levelsOf([...courses], course.path)
  const i = line.findIndex((c) => c.slug === slug)
  return { previous: line[i - 1] ?? null, next: line[i + 1] ?? null }
}

/**
 * Items for the catalogue, in the order of `courses`: a plain course, or one path that holds every course of it in `courses`.
 * `all` is the whole catalogue: a path with a single course in it (overall) stays a plain course.
 * -> [{ kind: 'course', course } | { kind: 'path', path, levels: [course, ...] }]
 */
export function groupByPath(courses, all = courses) {
  const size = new Map()
  for (const c of all) if (c.path) size.set(c.path, (size.get(c.path) ?? 0) + 1)
  const items = []
  const seen = new Map()
  for (const c of courses) {
    if (!c.path || (size.get(c.path) ?? 0) < 2) {
      items.push({ kind: 'course', course: c })
    } else if (seen.has(c.path)) {
      seen.get(c.path).levels.push(c)
    } else {
      const item = { kind: 'path', path: c.path, levels: [c] }
      seen.set(c.path, item)
      items.push(item)
    }
  }
  for (const item of seen.values()) item.levels.sort((a, b) => levelRank(a.level) - levelRank(b.level))
  return items
}

/** The level a student should open from a path card: the one in progress, else the first not finished, else the first. */
export function levelToOpen(levels) {
  return levels.find((c) => c.status === 'in_progress') ?? levels.find((c) => c.status !== 'completed') ?? levels[0]
}

/** What is wrong with the path fields of each course (an empty list means fine). Used by verify-lessons. */
export function pathProblems(courses) {
  const problems = []
  for (const c of courses) {
    const { path, level, recommendedPrerequisite: pre } = c
    if (!path && !level && !pre) continue
    if (!path) { problems.push(`${c.slug}: has a level or prerequisite but no path`); continue }
    if (!PATH_PATTERN.test(path)) problems.push(`${c.slug}: path must be lowercase letters, numbers and dashes`)
    if (!LEVELS.includes(level)) problems.push(`${c.slug}: level must be one of ${LEVELS.join(', ')}`)
    const twin = courses.find((o) => o.slug !== c.slug && o.path === path && o.level === level)
    if (LEVELS.includes(level) && twin) problems.push(`${c.slug}: ${path} already has a ${level} course (${twin.slug})`)
    if (pre) {
      const other = courses.find((o) => o.slug === pre)
      if (pre === c.slug) problems.push(`${c.slug}: a course cannot be its own prerequisite`)
      else if (!other) problems.push(`${c.slug}: recommended_prerequisite ${pre} is not a course`)
      else if (other.path !== path) problems.push(`${c.slug}: recommended_prerequisite ${pre} is not on the ${path} path`)
      else if (LEVELS.includes(level) && levelRank(other.level) >= levelRank(level)) problems.push(`${c.slug}: recommended_prerequisite ${pre} must be a lower level`)
    }
  }
  return problems
}

/** "Grades 6-12": the lowest and highest grade of the levels' bands (the first band's text if none has a number). */
export function gradeBandOf(levels) {
  const nums = levels.flatMap((c) => (c.gradeBand ?? '').match(/\d+/g) ?? []).map(Number)
  if (!nums.length) return levels[0]?.gradeBand ?? ''
  const lo = Math.min(...nums)
  const hi = Math.max(...nums)
  return lo === hi ? `Grade ${lo}` : `Grades ${lo}-${hi}`
}
