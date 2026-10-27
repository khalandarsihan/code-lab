// Drives a task's workspace through the real page, the way a student would, from the lesson's canonical answer.
// Used by tests/activities.spec.js and by the screenshot scripts.
import { expect } from '@playwright/test'
import { skeleton } from '../../src/tasks/checkers/trace_table.js'
import { buildFlatProgram } from './blockly.js'

/** Fill in an activity (the task must be showing). `spec` and `solution` come from the lesson JSON. */
export async function solveTask(page, type, spec, solution) {
  const workspace = page.locator('.task-workspace')
  switch (type) {
    case 'mcq':
      for (const i of solution.selected) await workspace.getByText(spec.options[i], { exact: true }).click()
      break
    case 'match':
      for (const [index, right] of Object.entries(solution.matches)) {
        await workspace.getByRole('button', { name: spec.pairs[Number(index)].left, exact: true }).click()
        await workspace.getByRole('button', { name: right, exact: true }).click()
      }
      break
    case 'sort':
      if (solution.placement) {
        for (const [item, bucket] of Object.entries(solution.placement)) {
          await workspace.getByRole('button', { name: item, exact: true }).first().click()
          await workspace.getByRole('button', { name: `Put the chosen item in ${bucket}`, exact: true }).click()
        }
      } else {
        for (let target = 0; target < solution.order.length; target++) {
          for (let guard = 0; guard < 20; guard++) {
            const texts = await workspace.locator('.task-ordered .task-chip').allTextContents()
            if (texts.indexOf(solution.order[target]) <= target) break
            await workspace.getByRole('button', { name: `Move ${solution.order[target]} up`, exact: true }).click()
          }
        }
      }
      break
    case 'hotspot':
      for (const id of solution.selected) {
        const segment = spec.segments.find((s) => s.id === id)
        await workspace.getByRole('button', { name: segment.text, exact: true }).click()
      }
      break
    case 'scenario': {
      let node = spec.nodes[spec.start]
      for (const index of solution.path) {
        await workspace.getByRole('button', { name: node.choices[index].label, exact: true }).click()
        await expect(workspace.locator('.task-story-feedback').last()).toBeVisible()
        node = spec.nodes[node.choices[index].next]
      }
      break
    }
    case 'circuit': {
      // parts from the tray, then every wire from the "connect with lists" panel (no dragging)
      const NAME = { battery: 'Battery', resistor: 'Resistor', led: 'LED', switch: 'Switch', button: 'Push button', buzzer: 'Buzzer', bulb: 'Bulb', sensor: 'Light sensor', fuse: 'Fuse' }
      const TERM = { '+': 'plus (+)', '-': 'minus (−)', a: 'anode (+, longer leg)', k: 'cathode (−, flat bar)', 1: 'end 1', 2: 'end 2' }
      const fixed = new Set((spec.fixed ?? []).map((p) => p.id))
      const label = (ref) => {
        const [id, term] = ref.split('.')
        const part = solution.parts.find((p) => p.id === id)
        return `${NAME[part.type]} ${id.replace(/\D+/, '')}, ${TERM[term]}`
      }
      for (const part of [...solution.parts].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))) {
        if (fixed.has(part.id)) continue
        await workspace.getByRole('button', { name: new RegExp(`^Add a ${NAME[part.type]} \\(`) }).click()
        if (part.ohms) {
          // a part that was just added is the selected one, so its properties are on show
          await workspace.getByLabel('Resistance').selectOption(String(part.ohms))
        }
      }
      await workspace.getByText('Connect parts with lists (no dragging needed)').click()
      for (const w of solution.wires) {
        await workspace.getByLabel('From terminal').selectOption({ label: label(w.a) })
        await workspace.getByLabel('To terminal').selectOption({ label: label(w.b) })
        await workspace.getByRole('button', { name: 'Connect', exact: true }).click()
      }
      break
    }
    case 'robot_grid':
      // blocks, dragged out of the toolbox with the mouse (flat programs only)
      await buildFlatProgram(page, solution.text)
      break
    case 'robot_nav':
    case 'robot_sumo':
      // the Python-like text, typed into the code editor (these programs have loops and sums that blocks need many drags for)
      await page.getByRole('button', { name: 'Python text' }).click()
      await page.locator('.cm-content').fill(solution.text)
      break
    case 'automation':
      // the Python-like text, typed into the code editor (control programs have loops, variables and timers)
      await page.getByRole('button', { name: 'Python text' }).click()
      await page.locator('.cm-content').fill(solution.text)
      break
    case 'trace_table': {
      const sk = skeleton(spec)
      for (const [key, value] of Object.entries(solution.cells)) {
        const [row, name] = key.split('.')
        await workspace.getByLabel(`Step ${Number(row) + 1}, after line ${sk.lines[Number(row)]}: the value of ${name}`, { exact: true }).fill(value)
      }
      break
    }
    case 'typing':
      await workspace.getByLabel(/^Type here$/).pressSequentially(solution.typed)
      break
    case 'fileexplorer': {
      const tree = workspace.getByRole('tree')
      const base = (path) => path.split('/').pop()
      for (const action of solution.actions) {
        if (action.op === 'create') {
          if (action.in) await tree.getByText(base(action.in), { exact: true }).click()
          else await workspace.getByRole('button', { name: 'My Files', exact: true }).click()
          await workspace.getByRole('button', { name: 'New folder', exact: true }).click()
          await workspace.getByLabel(/^Name of the new folder/).fill(action.name)
          await page.keyboard.press('Enter')
        } else if (action.op === 'rename') {
          await tree.getByText(base(action.path), { exact: true }).click()
          await workspace.getByRole('button', { name: 'Rename', exact: true }).click()
          await workspace.getByLabel(/^New name for/).fill(action.name)
          await page.keyboard.press('Enter')
        } else if (action.op === 'move') {
          await tree.getByText(base(action.path), { exact: true }).click()
          await workspace.getByRole('button', { name: 'Cut', exact: true }).click()
          await tree.getByText(base(action.to), { exact: true }).click()
          await workspace.getByRole('button', { name: 'Paste', exact: true }).click()
        } else if (action.op === 'delete') {
          await tree.getByText(base(action.path), { exact: true }).click()
          await workspace.getByRole('button', { name: 'Delete', exact: true }).click()
        } else if (action.op === 'restore') {
          await workspace.getByRole('button', { name: `Restore ${base(action.path)}`, exact: true }).click()
        }
      }
      break
    }
    case 'spreadsheet':
      for (const [ref, raw] of Object.entries(solution.cells ?? {})) {
        await workspace.locator(`[data-cell="${ref}"]`).click()
        await page.keyboard.type(raw)
        await page.keyboard.press('Enter')
      }
      if (solution.chart) {
        await workspace.getByLabel('Range to chart').fill(solution.chart.range)
        await workspace.getByRole('button', { name: 'Show chart', exact: true }).click()
      }
      break
    case 'fillblanks': {
      const ids = [...spec.text.matchAll(/\{blank:([A-Za-z0-9-]+)\}/g)].map((m) => m[1])
      for (const [n, id] of ids.entries()) {
        const field = workspace.getByLabel(`Blank ${n + 1}`, { exact: true })
        if (spec.blanks[id].options) await field.selectOption(solution.blanks[id])
        else await field.fill(solution.blanks[id])
      }
      break
    }
    case 'passwordmeter':
      // a made-up practice password that meets the usual rules (the meter works in the page; nothing is sent)
      await workspace.getByLabel('Make up a practice password').fill('Plum-Kettle-Rides-47-Trains')
      break
    default:
      throw new Error(`no solver for ${type}`)
  }
}
