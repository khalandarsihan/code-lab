// Lesson adapter: the only place components/hooks get lessons from.
//   listLessons() -> Promise<[{ id, track, title, grade, runtime, taskCount }]>
//   getLesson(id) -> Promise<Lesson | null>
// `@backend` is a build-time alias (see vite.config.js): adapters/local for VITE_BACKEND=local (default),
// adapters/frappe for VITE_BACKEND=frappe. Only the chosen folder is bundled, so a Frappe build
// contains no lesson JSON and therefore no solutions.
export * from '@backend/lessons.js'
