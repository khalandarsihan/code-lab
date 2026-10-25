// Checking a non-code task. `@backend` is chosen at build time (see lessonAdapter.js).
//   checkTaskAnswer({ lesson, task, answer }) -> Promise<{ passed, score, details }>
//   getTaskStat({ lesson, task, steps }) -> Promise<{ available, shown, mine, best, rank, outOf, percentile }>  (class leaderboard numbers; never names)
// Local demo: the lesson file carries the full spec, so the page runs the shared checker itself.
// Frappe: the page only has the public spec (no correct answers), so the server checks the answer
// (it runs the same checker in the marker service) and sends back feedback for that answer only.
export * from '@backend/tasks.js'
