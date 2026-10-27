// Courses, the student home and the teacher pages. `@backend` is chosen at build time (see lessonAdapter.js).
//   listCourses()      -> Promise<[Course]>          published courses with this student's progress
//   getCourse(slug)    -> Promise<CourseDetail|null>  course + ordered lessons with status; null if not found
//   getHome()          -> Promise<Home>               everything the student home shows
// Teachers (Frappe only; the local demo rejects these):
//   setClassOptions(className, { rewardsEnabled, soundAllowed }) switches the display of stars / badges / levels and the permission for sound for a class
//   listClasses(), getClassOverview(className), getStudentAttempts(className, student), getAttemptCode(attempt)
// Status values are 'not_started' | 'in_progress' | 'completed'.
export * from '@backend/courses.js'
