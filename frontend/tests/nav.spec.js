// Robot navigation in the local demo, in a real browser: a line-follower typed as text, watched and checked; the graph tab;
// the keyboard controls; a block program dragged out of the toolbox; reduced motion.
import { expect, test } from '@playwright/test'
import { dragBlockToProgram, setNumber } from './helpers/blockly.js'

test.use({ viewport: { width: 1400, height: 1500 } })

/** Pass the earlier tasks of a lesson by loading their solutions, so the one we want is showing. */
async function goToTask(page, lesson, index) {
  await page.goto(`/#/lesson/${lesson}`)
  await expect(page.getByRole('heading', { name: 'Task 1', level: 2 })).toBeVisible()
  for (let i = 0; i < index; i++) {
    await page.getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('button', { name: 'Show it in the activity' }).click()
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-pass')).toBeVisible()
    await page.getByRole('button', { name: /^Next/ }).click()
  }
  await expect(page.getByRole('heading', { name: `Task ${index + 1}`, level: 2 })).toBeVisible()
}

test('navigation: a line-follower typed as text runs, ends in plain words, shows its graph, and Check passes', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await goToTask(page, 'rn-05-proportional-control', 3)
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-fail')).toBeVisible() // the starter (on/off) is not smooth enough
  await page.getByRole('button', { name: 'Python text' }).click()
  await page.locator('.cm-content').fill('while True:\n    error = line_left() - line_right()\n    set_speed(70 + 0.5 * error, 70 - 0.5 * error)\n')
  await page.getByRole('button', { name: '4×', exact: true }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.locator('.robot-message')).toContainText('Your robot reached the goal in', { timeout: 30_000 })
  await expect(page.locator('.nav-counters, .robot-counters')).toContainText('Distance from the line')
  await page.getByRole('tab', { name: 'Graph' }).click()
  await expect(page.locator('.nav-plot')).toHaveCount(2) // readings, and wheel speeds
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible()
  expect(errors).toEqual([])
})

test('navigation: a robot that drifts off the line is told when and what the sensors saw, and the failure is marked', async ({ page }) => {
  await goToTask(page, 'rn-04-line-sensing', 3)
  await page.getByRole('button', { name: 'Python text' }).click()
  await page.locator('.cm-content').fill('while True:\n    set_speed(60, 60)\n')
  await page.getByRole('button', { name: '4×', exact: true }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.locator('.robot-message')).toContainText('Your robot drifted off the line at', { timeout: 30_000 })
  await expect(page.locator('.robot-message')).toContainText('the middle sensor saw white')
  await expect(page.locator('.nav-failure')).toBeVisible()
})

test('navigation: keyboard controls, the replay slider and Step', async ({ page }) => {
  await goToTask(page, 'rn-01-driving', 1)
  await page.getByRole('button', { name: 'Python text' }).click()
  await page.locator('.cm-content').fill('drive(100)\nwait(10)\n')
  const time = () => page.locator('.nav-time-num').textContent().then(Number)
  await page.getByTestId('nav-arena').focus()
  await page.keyboard.press('.') // one Step (0.2 s)
  await expect.poll(time).toBeGreaterThan(0)
  const afterStep = await time()
  await page.keyboard.press('+') // faster
  await expect(page.getByRole('button', { name: '2×', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press(' ') // play
  await expect.poll(time, { timeout: 20_000 }).toBeGreaterThan(afterStep + 1)
  await page.keyboard.press(' ') // pause
  const paused = await time()
  await page.waitForTimeout(500)
  expect(await time()).toBe(paused)
  await page.keyboard.press('ArrowLeft') // back in the replay
  expect(await time()).toBeLessThan(paused)
  await page.keyboard.press('r')
  expect(await time()).toBe(0)
})

test('navigation: blocks dragged out of the nav toolbox make a program that runs', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await goToTask(page, 'rn-01-driving', 1)
  await expect(page.locator('.blocklySvg')).toBeVisible()
  // the starter is `drive(100)` (it ends too soon): add a wait under it
  await dragBlockToProgram(page, 'wait')
  await setNumber(page, 1, 10)
  await page.getByRole('button', { name: 'Show as Python' }).click()
  await expect(page.locator('.bl-python')).toHaveText('drive(100)\nwait(10)\n')
  await page.getByRole('button', { name: '4×', exact: true }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.locator('.robot-message')).toContainText('Your robot reached the goal', { timeout: 30_000 })
  await expect(page.locator('.blocklyHighlighted')).toHaveCount(0) // the run is over: nothing is running
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible()
  expect(errors).toEqual([])
})

test('navigation: with reduced motion the replay moves in steps', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1400, height: 1500 } })
  const page = await context.newPage()
  await goToTask(page, 'rn-01-driving', 1)
  await page.getByRole('button', { name: 'Python text' }).click()
  await page.locator('.cm-content').fill('drive(100)\nwait(10)\n')
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  const seen = new Set()
  for (let i = 0; i < 6; i++) {
    seen.add(Number(await page.locator('.nav-time-num').textContent()))
    await page.waitForTimeout(220)
  }
  // jumps of half a second of robot time: every value is a multiple of 0.5 (give or take the frame size)
  for (const v of seen) expect(Math.abs(v * 2 - Math.round(v * 2))).toBeLessThan(0.2)
  await context.close()
})
