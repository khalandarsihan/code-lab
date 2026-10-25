// Courses, the student home and the teacher pages from the Frappe API (see codelab/api.py).
// The API's snake_case and "In progress" become the camelCase and in_progress the app uses.
import { camelize } from '../camelize.js'
import { ApiError, get, post } from './api.js'

export const listCourses = async () => camelize(await get('get_courses'))

export async function getCourse(slug) {
  try {
    return camelize(await get('get_course', { slug }))
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

export const getHome = async () => camelize(await get('get_home'))

export const listClasses = async () => camelize(await get('get_my_classes'))
export const setClassOptions = async (className, { rewardsEnabled, soundAllowed } = {}) =>
  camelize(await post('set_class_options', {
    class_name: className,
    rewards_enabled: rewardsEnabled === undefined ? undefined : rewardsEnabled ? 1 : 0,
    sound_allowed: soundAllowed === undefined ? undefined : soundAllowed ? 1 : 0,
  }))
export const getClassOverview = async (className) => camelize(await get('get_class_overview', { class_name: className }))
export const getStudentAttempts = async (className, student) =>
  camelize(await get('get_student_attempts', { class_name: className, student }))
export const getAttemptCode = async (attempt) => camelize(await get('get_attempt_code', { attempt }))
