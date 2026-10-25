// Robot Grid World in the local demo, in a real browser: a block program built by dragging, the same one built with the
// keyboard alone, the animation and the plain-language ending, and Check.
import { expect, test } from '@playwright/test'
import { dragBlockToProgram, pressKeys, setNumber } from './helpers/blockly.js'

test.use({ viewport: { width: 1400, height: 1000 } })

const lesson = '/#/lesson/rg-01-give-commands'

test('robot: drag a block out of the toolbox, set its number, watch the robot, and Check passes', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(lesson)
  await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-fail')).toBeVisible() // the empty program does not pass
  await dragBlockToProgram(page, 'move forward')
  await setNumber(page, 0, 4)
  await page.getByRole('button', { name: 'Show as Python' }).click()
  await expect(page.locator('.bl-python')).toHaveText('move_forward(4)\n')
  await expect(page.getByText('Blocks: 1')).toBeVisible()
  await page.getByRole('slider', { name: /Speed/ }).fill('5')
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.locator('.robot-message')).toHaveText('Your robot reached the goal in 4 steps.', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible()
  expect(errors).toEqual([])
})

test('robot: step by step, the robot says what it did and the block it runs is outlined; Reset puts it back', async ({ page }) => {
  await page.goto(lesson)
  await dragBlockToProgram(page, 'move forward')
  await setNumber(page, 0, 2)
  await page.getByRole('button', { name: 'Step', exact: true }).click()
  await expect(page.getByText('Steps: 1 of 200')).toBeVisible()
  await expect(page.locator('.robot-ws [role="status"]').first()).toContainText('Step 1: moved to column 2, row 1')
  await expect(page.locator('.blocklyHighlighted')).toHaveCount(1)
  await page.getByRole('button', { name: 'Step', exact: true }).click() // the last step: the ending is said in words
  await expect(page.getByRole('button', { name: 'Step', exact: true })).toBeDisabled()
  await expect(page.locator('.robot-message')).toContainText('The program finished, but the robot is at column 3')
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(page.getByText('Steps: 0 of 200')).toBeVisible()
})

test('robot: the whole task can be done with the keyboard alone', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(lesson)
  await expect(page.locator('.blocklySvg')).toBeVisible()
  await page.getByRole('button', { name: 'Show as Python' }).focus()
  await page.keyboard.press('Tab') // into the block area: the first block of the toolbox
  await expect(page.locator('.blocklyActiveFocus')).toHaveAttribute('aria-label', /move forward/)
  // add it to the program (Enter), choose where it goes (up: under "when run"), put it there (Enter)
  await pressKeys(page, ['Enter', 'ArrowUp', 'Enter'])
  // jump to the program (w), "when run" (down), the move forward block (down), inside it: the number (right), edit it (Enter)
  await pressKeys(page, ['w', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter', 'Control+A'])
  await page.keyboard.type('4')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Show as Python' }).click()
  await expect(page.locator('.bl-python')).toHaveText('move_forward(4)\n')
  // the page's own buttons are reachable too
  await page.getByRole('button', { name: 'Run', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.robot-message')).toContainText('reached the goal', { timeout: 15_000 })
  await page.getByRole('button', { name: 'Check my work' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.results-pass')).toBeVisible()
  expect(errors).toEqual([])
})

