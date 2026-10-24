// The class heatmap (codelab/class_heatmap.py). Cells stay compact arrays [state, attempts, seconds, hints].
import { camelKeys } from '../camelKeys.js'
import { get } from './api.js'

export async function getClassHeatmap(className, { course, stuckAttempts, stuckTimeMultiple } = {}) {
  return camelKeys(await get('get_class_heatmap', { class_name: className, course, stuck_attempts: stuckAttempts, stuck_time_multiple: stuckTimeMultiple }))
}
export async function getHeatmapCell(className, student, lesson, taskId) {
  return camelKeys(await get('get_heatmap_cell', { class_name: className, student, lesson, task_id: taskId }))
}
