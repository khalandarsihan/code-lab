// Drives the real Blockly editor with the mouse, the way a student would (drag a block out of the toolbox and drop it under the
// last block, click a number and type). Used by tests/robot.spec.js and by solveTask.
import { expect } from '@playwright/test'

/** Drag the toolbox block whose text starts with `label` under the last block of the stack that starts at "when run". */
export async function dragBlockToProgram(page, label) {
  await page.locator('.bl-host').scrollIntoViewIfNeeded()
  const flyoutBlock = page.locator('.blocklyFlyout .blocklyDraggable').filter({ hasText: label }).first()
  await expect(flyoutBlock).toBeVisible()
  const from = await flyoutBlock.boundingBox()
  // the bottom of the stack: the lowest block in the main workspace
  const blocks = await page.locator('.blocklySvg .blocklyDraggable').evaluateAll((els) =>
    els.filter((e) => !e.closest('.blocklyFlyout')).map((e) => {
      const b = e.getBoundingClientRect()
      return { y: b.y, bottom: b.bottom, x: b.x, height: b.height, cls: e.getAttribute('class') }
    }),
  )
  const lowest = blocks.reduce((a, b) => (b.bottom > a.bottom ? b : a))
  const point = { x: lowest.x + 40, y: lowest.bottom + from.height / 2 + 2 }
  await page.mouse.move(from.x + 30, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + 50, from.y + from.height / 2 + 10, { steps: 4 })
  await page.mouse.move(point.x, point.y, { steps: 14 })
  await page.mouse.up()
  await page.waitForTimeout(250)
}

/** Set the number in the n-th block of the main workspace that has a number field (0 = the first one placed). */
export async function setNumber(page, n, value) {
  await page.locator('.bl-host').scrollIntoViewIfNeeded()
  const fields = page.locator('.blocklySvg .blocklyEditableField')
  const all = await fields.evaluateAll((els) => els.map((e, i) => (e.closest('.blocklyFlyout') ? -1 : i)).filter((i) => i >= 0))
  await fields.nth(all[n]).click()
  await page.keyboard.press('Control+A')
  await page.keyboard.type(String(value))
  await page.keyboard.press('Enter')
  await page.waitForTimeout(150)
}

/** Build a flat program of simple commands ("move_forward(4)", "turn_right()") from the solution text. */
export async function buildFlatProgram(page, text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  let numbered = 0
  for (const line of lines) {
    const m = /^(move_forward|turn_left|turn_right|pick_up|put_down|wait)\((\d*)\)$/.exec(line)
    if (!m) throw new Error(`buildFlatProgram only handles flat programs, not "${line}"`)
    await dragBlockToProgram(page, { move_forward: 'move forward', turn_left: 'turn left', turn_right: 'turn right', pick_up: 'pick up', put_down: 'put down', wait: 'wait' }[m[1]])
    if (m[1] === 'move_forward') await setNumber(page, numbered++, m[2])
  }
}

/** Press keys one at a time, giving Blockly a moment to move its focus after each (it does it asynchronously). */
export async function pressKeys(page, keys) {
  for (const key of keys) {
    await page.keyboard.press(key)
    await page.waitForTimeout(200)
  }
}
