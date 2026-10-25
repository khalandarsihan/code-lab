// The teacher side of challenges (codelab/challenges.py): a class's leaderboard WITH names, and its settings.
import { camelKeys } from '../camelKeys.js'
import { get, post } from './api.js'

export const listChallenges = async () => camelKeys(await get('list_challenges'))
export const getChallengeBoard = async (className, lesson, taskId) => camelKeys(await get('get_challenge_board', { class_name: className, lesson_id: lesson, task_id: taskId }))
export const setChallengeBoard = async (className, lesson, taskId, { hidden, windowStartMs, windowEndMs, clearWindow, reset } = {}) =>
  camelKeys(await post('set_challenge_board', {
    class_name: className, lesson_id: lesson, task_id: taskId,
    hidden: hidden === undefined ? undefined : hidden ? 1 : 0,
    window_start_ms: windowStartMs, window_end_ms: windowEndMs,
    clear_window: clearWindow ? 1 : 0, reset: reset ? 1 : 0,
  }))
