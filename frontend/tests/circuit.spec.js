// The circuit workspace in the local demo, in a real browser: build a simple LED circuit with the mouse (tray, then terminal to
// terminal), drag a part, try the switch and the light slider, then Check. Also the same with lists only.
import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 1400, height: 1300 } })

async function toTask(page, lessonId, index) {
  await page.goto(`/#/lesson/${lessonId}`)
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
const terminal = (page, ref) => page.locator(`[data-ref="${ref}"] .terminal-hit`)
const join = async (page, a, b) => {
  await terminal(page, a).click()
  await terminal(page, b).click()
}

test('circuit: add parts from the tray, join terminals by clicking, and the LED lights; Check passes', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await toTask(page, 'ce-01-what-is-a-circuit', 2)
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-fail')).toBeVisible() // only the battery is there
  await page.getByRole('button', { name: /^Add a Resistor/ }).click()
  await page.getByRole('button', { name: /^Add a LED/ }).click()
  await expect(page.locator('.circuit-says')).toContainText('LED 1 is off because there is no complete loop')
  await join(page, 'battery1.+', 'resistor1.1')
  await expect(page.locator('.circuit-pending')).toBeHidden()
  await join(page, 'resistor1.2', 'led1.a')
  await join(page, 'led1.k', 'battery1.-')
  await expect(page.locator('.circuit-says')).toContainText('LED 1 is lit')
  await expect(page.locator('.wire-flow').first()).toBeVisible() // current is shown moving in the wires
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible()
  expect(errors).toEqual([])
})

test('circuit: a part can be dragged, selected and removed, and Undo brings it back', async ({ page }) => {
  await toTask(page, 'ce-01-what-is-a-circuit', 2)
  await page.getByRole('button', { name: /^Add a Resistor/ }).click()
  const part = page.locator('.circuit-part').filter({ hasText: 'Resistor 1' })
  const before = await part.getAttribute('transform')
  const box = await part.locator('.part-frame').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 60, { steps: 8 })
  await page.mouse.up()
  expect(await part.getAttribute('transform')).not.toBe(before)
  await page.getByRole('button', { name: 'Remove selected' }).click()
  await expect(page.locator('.circuit-part').filter({ hasText: 'Resistor 1' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.circuit-part').filter({ hasText: 'Resistor 1' })).toHaveCount(1)
})

test('circuit: everything can be done with the keyboard and the lists (no dragging)', async ({ page }) => {
  await toTask(page, 'ce-01-what-is-a-circuit', 2)
  await page.getByRole('button', { name: /^Add a Resistor/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: /^Add a LED/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByText('Connect parts with lists (no dragging needed)').click()
  const connect = async (from, to) => {
    await page.getByLabel('From terminal').selectOption({ label: from })
    await page.getByLabel('To terminal').selectOption({ label: to })
    await page.getByRole('button', { name: 'Connect' }).focus()
    await page.keyboard.press('Enter')
  }
  await connect('Battery 1, plus (+)', 'Resistor 1, end 1')
  await connect('Resistor 1, end 2', 'LED 1, anode (+, longer leg)')
  await connect('LED 1, cathode (−, flat bar)', 'Battery 1, minus (−)')
  await expect(page.locator('.circuit-says')).toContainText('LED 1 is lit')
  await expect(page.getByText('Connected LED 1, cathode (−, flat bar) to Battery 1, minus (−).')).toBeAttached()
  await page.getByRole('button', { name: 'Check my work' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.results-pass')).toBeVisible()
})

test('circuit: the light slider and the situations change what the night light does', async ({ page }) => {
  await toTask(page, 'ce-05-sensors', 2)
  await page.getByRole('button', { name: 'Show solution' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
  await page.getByRole('button', { name: 'Show it in the activity' }).click()
  await page.getByRole('button', { name: 'Bright light' }).click()
  await expect(page.locator('.circuit-says')).toContainText(/LED 1 is off because only 1\.\d+ V reaches it/)
  await page.getByRole('button', { name: 'Dark' }).click()
  await expect(page.locator('.circuit-says')).toContainText('LED 1 is lit')
  await page.getByRole('slider', { name: /Light level/ }).fill('100')
  await expect(page.locator('.circuit-says')).toContainText('LED 1 is off')
})
