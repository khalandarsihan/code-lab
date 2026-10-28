// The local demo has no institutes, memberships or rosters: they need a Code Lab server.
const unavailable = async () => {
  throw new Error('Institutes and rosters need a Code Lab server. They are not part of the local demo.')
}

export const listInstitutes = unavailable
export const getInstitute = unavailable
export const saveInstitute = unavailable
export const setInstituteStatus = unavailable
export const addInstituteAdmin = unavailable
export const getInstituteAdminOverview = unavailable
export const listMemberships = unavailable
export const saveMembership = unavailable
export const endInstituteMembership = unavailable
export const saveClass = unavailable
export const archiveClass = unavailable
export const getAuditLog = unavailable
export const addClassStudents = unavailable
export const removeClassStudent = unavailable
export const moveClassStudent = unavailable
export const getRosterCandidates = unavailable
export const getClassPage = unavailable
export const exportUrl = () => ''
export const previewRosterImport = unavailable
export const runRosterImport = unavailable
export const uploadInstituteImage = unavailable
export const removeInstituteImage = unavailable
export const getCertificateProvider = unavailable
export const saveCertificateProvider = unavailable
export const uploadProviderSignature = unavailable
export const removeProviderSignature = unavailable
export const listCourseChoices = unavailable
export const setMembershipCourses = unavailable
export const searchUsers = unavailable
export const resetMemberPasswords = unavailable
export const setMembershipAccess = unavailable
export const listInstituteStudents = unavailable
export const getInstituteStudentAttempts = unavailable
export const getInstituteStudentHeatmap = unavailable
export const getInstituteStudentCell = unavailable
