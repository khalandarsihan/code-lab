// Automation in the local demo: run a greenhouse task on the simulated machine, read the plain-language feedback, and press Check.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const lesson = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'src', 'lessons', 'sm-05-smart-greenhouse.json'), 'utf8'))
const task = lesson.tasks.find((t) => t.id === 'greenhouse-temperature')

test('automation: run the greenhouse task, see the machine, the gauges and the feedback, then Check passes', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`/#/lesson/${lesson.id}`)
  for (let i = 0; i < lesson.tasks.indexOf(task); i++) {
    await page.getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('button', { name: 'Show it in the activity' }).click()
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: /^Next/ }).click()
  }
  const ws = page.locator('.task-workspace')
  await expect(ws.getByRole('timer', { name: 'Time of day in the run' })).toBeVisible()
  await expect(ws.getByRole('meter', { name: 'temperature' })).toBeVisible()
  await expect(ws.getByText('Keep the temperature between 18 and 28 °C for at least 90 percent of the time.')).toBeVisible()
  await expect(ws.getByText(/also work in 2 other situations you cannot see/)).toBeVisible()
  // the starter does nothing: Check says so
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-fail')).toBeVisible()
  // write the program as text, run it fast
  await ws.getByRole('button', { name: 'Python text' }).click()
  await ws.locator('.cm-content').fill(task.solution.text)
  await ws.getByRole('button', { name: '8×' }).click()
  await ws.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(ws.locator('.auto-feedback')).toContainText(/The temperature (stayed in its safe range the whole time|was in its safe range \d+ percent of the time)/, { timeout: 40_000 })
  await expect(ws.getByRole('slider', { name: /Replay/ })).toBeVisible()
  await ws.getByRole('tab', { name: 'Graph' }).click()
  await expect(ws.getByRole('img', { name: 'Graph of the run' })).toBeVisible()
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 20_000 })
  expect(errors).toEqual([])
})

test('automation: a typo in a machine name is explained, with the line, and nothing runs', async ({ page }) => {
  await page.goto(`/#/lesson/${lesson.id}`)
  for (let i = 0; i < lesson.tasks.indexOf(task); i++) {
    await page.getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('button', { name: 'Show it in the activity' }).click()
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: /^Next/ }).click()
  }
  const ws = page.locator('.task-workspace')
  await ws.getByRole('button', { name: 'Python text' }).click()
  await ws.locator('.cm-content').fill('while True:\n    turn_on("heeter")\n')
  await ws.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(ws.getByText(/line 2: There is no machine called "heeter"/)).toBeVisible()
})
