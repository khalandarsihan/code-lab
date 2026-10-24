// Lessons from the Frappe API. Tasks arrive WITHOUT their solution (see codelab.api.get_lesson).
import { ApiError, get } from './api.js'

export function listLessons() {
  return get('list_lessons')
}

export async function getLesson(id) {
  try {
    return await get('get_lesson', { lesson_id: id })
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}
