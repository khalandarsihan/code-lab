// Local demo: lessons are bundled JSON that carries the full spec (task.fullSpec), so the shared checker runs right here.
import { checkTask } from '../../tasks/checkers/index.js'

export async function checkTaskAnswer({ task, answer }) {
  return checkTask(task.type, task.fullSpec, answer)
}
