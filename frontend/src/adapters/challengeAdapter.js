// Teachers: the class leaderboard of a challenge (names, hide, reset, challenge day). `@backend` is chosen at build time.
//   listChallenges() -> Promise<[{ lesson, lessonTitle, taskId, taskType, metric, better, instruction }]>
//   getChallengeBoard(className, lesson, taskId) -> Promise<{ metric, better, tiers, students, rows, hidden, windowStartMs, windowEndMs, resetOnMs }>
//   setChallengeBoard(className, lesson, taskId, { hidden, windowStartMs, windowEndMs, clearWindow, reset }) -> the board
export * from '@backend/challenges.js'
