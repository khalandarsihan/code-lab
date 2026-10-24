// The local demo has no accounts, classes or tests. These exist so the same code compiles; nothing is shown.
const none = async () => {
  throw new Error('Tests need a Code Lab server. They are not part of the local demo.')
}

export const getUpcomingTests = async () => []
export const getTestIntro = none
export const startTest = none
export const getTestSession = none
export const saveAnswer = none
export const recordFocusLost = none
export const submitTest = none
export const getTestResult = none
export const testsAvailable = false
