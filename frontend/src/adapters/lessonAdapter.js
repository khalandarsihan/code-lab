// Lesson adapter: the only place components/hooks get lessons from.
// Default implementation reads the bundled JSON files in src/lessons.
// To use Frappe later, replace the two functions below with REST calls
// (see "Connecting to Frappe" in the README). Keep the return shapes.
//
//   listLessons() -> Promise<[{ id, track, title, grade, runtime, taskCount }]>
//   getLesson(id) -> Promise<Lesson | null>

const modules = import.meta.glob('../lessons/*.json', { eager: true })

const lessons = Object.keys(modules)
  .sort()
  .map((path) => modules[path].default ?? modules[path])

export async function listLessons() {
  return lessons.map((l) => ({
    id: l.id,
    track: l.track,
    title: l.title,
    grade: l.grade,
    runtime: l.runtime,
    taskCount: l.tasks.length,
  }))
}

export async function getLesson(id) {
  const lesson = lessons.find((l) => l.id === id)
  return lesson ? structuredClone(lesson) : null
}
