// Institutes, memberships, classes and rosters. `@backend` is chosen at build time (see lessonAdapter.js); the local demo rejects every call.
// Platform admin:  listInstitutes(), getInstitute(name), saveInstitute(data, name?), setInstituteStatus(name, status), addInstituteAdmin(name, user, fullName?)
// Institute admin: getInstituteAdminOverview(), listMemberships({ role, status, search }), saveMembership({ user, role, isPractice, note, startDate, endDate }),
//                  endInstituteMembership(name), saveClass(data), archiveClass(className, archived), getAuditLog()
// Rosters:         addClassStudents(className, users) -> { added, skipped: [{ user, reason }] }, removeClassStudent(className, user),
//                  moveClassStudent(user, fromClass, toClass), getRosterCandidates(className, search)
// Import:          previewRosterImport(csvText, { createClasses }) -> { rows, problems, warnings, counts, canImport }   writes nothing
//                  runRosterImport(csvText, { createClasses, practice }) -> the plan plus { done, created: [{ user, username, fullName, role, class, temporaryPassword }] }
//                  (the temporary passwords come back once; the page offers them as a download and keeps nothing)
// Export:          exportUrl('json' | 'csv') -> a download link for this institute's data (institute admin; written to the audit log)
// Teachers:        getClassPage(className) -> { class, students, courses, tests, canEditRoster }
// The server decides who may do each of these; the pages only choose what to show.
export * from '@backend/roster.js'
