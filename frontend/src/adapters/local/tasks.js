// Local demo: lessons are bundled JSON with the full spec, so the shared checker runs right here.
import { checkTask } from '../../tasks/checkers/index.js'

export async function checkTaskAnswer({ task, answer }) {
  return checkTask(task.type, task.spec, answer)
}
