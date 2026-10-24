// Timed tests (student side). `@backend` is chosen at build time (see lessonAdapter.js).
//   getUpcomingTests()   -> Promise<[TestCard]>          open, scheduled and recently closed tests for this student
//   getTestIntro(test)   -> Promise<TestIntro>           title, instructions, rules, window, state (no questions)
//   startTest(test)      -> Promise<{ attempt, deadlineMs, serverTimeMs, ... }>   starts or resumes the one attempt
//   getTestSession(test) -> Promise<Session>             items without answers or solutions, saved answers, deadline
//   saveAnswer({ attempt, item, answer }), recordFocusLost(attempt), submitTest(attempt), getTestResult(attempt)
// Local mode: getUpcomingTests() is always [] and everything else rejects.
export * from '@backend/tests.js'
