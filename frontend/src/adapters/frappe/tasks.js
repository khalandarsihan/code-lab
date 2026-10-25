// Frappe: the correct answers never reach the browser. The answer goes to the server, which has it checked by the marker
// service (the same checker code) and returns { passed, score, details } for that answer only.
import { post } from './api.js'

export async function checkTaskAnswer({ lesson, task, answer }) {
  return post('check_task', { lesson_id: lesson.id, task_id: task.id, answer: JSON.stringify(answer) })
}
