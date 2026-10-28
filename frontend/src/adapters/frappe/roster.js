// Institutes, memberships, classes and rosters (codelab/institute_api.py). Rows keep the server's field names, in camelCase.
import { camelKeys } from '../camelKeys.js'
import { get, post, sitePrefix } from './api.js'

// Platform admin
export const listInstitutes = async () => camelKeys(await get('list_institutes'))
export const getInstitute = async (institute) => camelKeys(await get('get_institute', { institute }))
export const saveInstitute = async (data, institute) => camelKeys(await post('save_institute', { data: JSON.stringify(data), institute }))
export const setInstituteStatus = async (institute, status) => camelKeys(await post('set_institute_status', { institute, status }))
export const addInstituteAdmin = async (institute, user, fullName) => camelKeys(await post('add_institute_admin', { institute, user, full_name: fullName }))

// Images and the certificate provider. Images are PNGs sent as base64; the server checks type, size and who may change what.
export const uploadInstituteImage = async (kind, data, institute) => camelKeys(await post('upload_institute_image', { kind, data, institute }))
export const removeInstituteImage = async (kind, institute) => camelKeys(await post('remove_institute_image', { kind, institute }))
export const getCertificateProvider = async () => camelKeys(await get('get_certificate_provider'))
export const saveCertificateProvider = async (p) =>
  camelKeys(await post('save_certificate_provider', { name: p.name, signatory_name: p.signatoryName, signatory_title: p.signatoryTitle }))
export const uploadProviderSignature = async (data) => camelKeys(await post('upload_provider_signature', { data }))
export const removeProviderSignature = async () => camelKeys(await post('remove_provider_signature'))

// Which courses a student may open, and name suggestions while typing in Add a role
export const listCourseChoices = async () => camelKeys(await get('list_course_choices'))
export const setMembershipCourses = async (memberships, courses) =>
  camelKeys(await post('set_membership_courses', { memberships: JSON.stringify(memberships), courses: JSON.stringify(courses) }))
export const searchUsers = async (query) => camelKeys(await get('search_users', { query }))

// New one-time passwords for people (shown once, nothing is stored)
export const resetMemberPasswords = async (memberships) => camelKeys(await post('reset_member_passwords', { memberships: JSON.stringify(memberships) }))

// Bring ended memberships back and set (or clear) their last day
export const setMembershipAccess = async (memberships, endDate) => camelKeys(await post('set_membership_access', { memberships: JSON.stringify(memberships), end_date: endDate || '' }))

// Every active student of the institute, in a class or not (same shape as a class overview), and one student's recent attempts
export const listInstituteStudents = async (search) => camelKeys(await get('list_institute_students', { search }))
export const getInstituteStudentAttempts = async (student) => camelKeys(await get('get_institute_student_attempts', { student }))

// One student's heatmap across a course (cells are compact arrays [state, attempts, seconds, hints]) and one cell in detail
export const getInstituteStudentHeatmap = async (student, { course } = {}) => camelKeys(await get('get_institute_student_heatmap', { student, course }))
export const getInstituteStudentCell = async (student, lesson, taskId) => camelKeys(await get('get_institute_student_cell', { student, lesson, task_id: taskId }))

// Institute admin
export const getInstituteAdminOverview = async () => camelKeys(await get('get_institute_admin_overview'))
export const listMemberships = async ({ role, status, search } = {}) => camelKeys(await get('list_memberships', { role, status, search }))
export const saveMembership = async (m) =>
  camelKeys(await post('save_membership', { user: m.user, role: m.role, is_practice: m.isPractice ? 1 : 0, note: m.note, start_date: m.startDate, end_date: m.endDate }))
export const endInstituteMembership = async (name) => camelKeys(await post('end_institute_membership', { name }))
export const saveClass = async (data) => camelKeys(await post('save_class', { data: JSON.stringify(data) }))
export const archiveClass = async (className, archived = true) => camelKeys(await post('archive_class', { class_name: className, archived: archived ? 1 : 0 }))
export const getAuditLog = async () => camelKeys(await get('get_audit_log'))

// Rosters (institute admin; a teacher too when the institute allows it)
export const addClassStudents = async (className, students) => camelKeys(await post('add_class_students', { class_name: className, students: JSON.stringify(students) }))
export const removeClassStudent = async (className, student) => camelKeys(await post('remove_class_student', { class_name: className, student }))
export const moveClassStudent = async (student, fromClass, toClass) => camelKeys(await post('move_class_student', { student, from_class: fromClass, to_class: toClass }))
export const getRosterCandidates = async (className, search) => camelKeys(await get('get_roster_candidates', { class_name: className, search }))

// Bulk import of accounts and memberships from a CSV (institute admin; the platform admin for the institute they have open)
export const previewRosterImport = async (csvText, { createClasses = false } = {}) => camelKeys(await post('preview_roster_import', { csv_text: csvText, create_classes: createClasses ? 1 : 0 }))
export const runRosterImport = async (csvText, { createClasses = false, practice = false } = {}) =>
  camelKeys(await post('run_roster_import', { csv_text: csvText, create_classes: createClasses ? 1 : 0, practice: practice ? 1 : 0 }))

/** A link, not a fetch: the browser downloads the file with the session cookie and the server checks who is asking. */
export const exportUrl = (format) => `${sitePrefix}/api/method/codelab.api.export_institute_data?format=${encodeURIComponent(format)}`

// Teachers
export const getClassPage = async (className) => camelKeys(await get('get_class_page', { class_name: className }))
