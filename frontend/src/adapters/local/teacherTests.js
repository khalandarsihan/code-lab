// The local demo has no teacher area.
const unavailable = async () => {
  throw new Error('Test pages need a Code Lab server. They are not part of the local demo.')
}
export const listTests = unavailable
export const getTest = unavailable
export const createTest = unavailable
export const updateTest = unavailable
export const publishTest = unavailable
export const unpublishTest = unavailable
export const duplicateTest = unavailable
export const closeTest = unavailable
export const deleteTest = unavailable
export const previewTest = unavailable
export const browseCourseTasks = unavailable
export const getTestResults = unavailable
export const getAttemptDetail = unavailable
export const overrideScore = unavailable
export const setAttemptComment = unavailable
export const releaseResults = unavailable
export const retryMarking = unavailable
export const exportResultsCsv = unavailable
