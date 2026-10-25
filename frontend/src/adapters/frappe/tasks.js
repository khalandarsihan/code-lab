// Frappe: the correct answers never reach the browser. The answer goes to the server, which has it checked by the marker
// service (the same checker code) and returns { passed, score, details } for that answer only.
import { camelize } from '../camelize.js'
import { get, post } from './api.js'

export async function checkTaskAnswer({ lesson, task, answer }) {
  return post('check_task', { lesson_id: lesson.id, task_id: task.id, answer: JSON.stringify(answer) })
}

/** How this student's best compares with their class (numbers only). Any problem just means "no comparison". */
export async function getTaskStat({ lesson, task }) {
  try {
    const stat = await get('get_task_stat', { lesson_id: lesson.id, task_id: task.id })
    return camelize(stat)
  } catch {
    return { available: false }
  }
}
