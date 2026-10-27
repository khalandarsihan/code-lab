// The four AI task types in the local demo: complete one task of each with the keyboard and the page's own controls, then press Check.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const lesson = (id) => JSON.parse(readFileSync(join(import.meta.dirname, '..', 'src', 'lessons', `${id}.json`), 'utf8'))

/** Pass every task before `target` by loading its solution, so the page opens at the task we want. */
async function openTask(page, id, target) {
  const l = lesson(id)
  await page.goto(`/#/lesson/${id}`)
  for (let i = 0; i < l.tasks.findIndex((t) => t.id === target); i++) {
    await page.getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Show solution' }).click()
    await page.getByRole('button', { name: 'Show it in the activity' }).click()
    await page.getByRole('button', { name: 'Check my work' }).click()
    await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
    await page.getByRole('button', { name: /^Next/ }).click()
  }
  return { ws: page.locator('.task-workspace'), task: l.tasks.find((t) => t.id === target) }
}

test('ml_classify: teach with the keyboard menu, see live predictions and "Why?", then Check', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const { ws, task } = await openTask(page, 'aw-02-teach-a-classifier', 'teach-shapes')
  const solution = task.solution.taught
  const rows = new Map(task.spec.dataset.rows.map((r) => [r.id, r]))
  for (const [id, label] of Object.entries(solution)) {
    await ws.getByRole('region', { name: 'Examples to teach from' }).getByRole('button', { name: rows.get(id).show.caption, exact: true }).click()
    await ws.getByRole('combobox').selectOption({ label: label === 'circle' ? 'Circle' : 'Square' })
    await ws.getByRole('button', { name: 'Do it' }).click()
  }
  await expect(ws.getByText('Examples taught: 2 (try to use at most 6)')).toBeVisible()
  await ws.getByRole('button', { name: 'Why?' }).first().click()
  await expect(ws.getByText(/taught examples? (are|is) the closest|closest/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
  await expect(ws.getByRole('meter', { name: 'Hidden items' })).toBeVisible()
  expect(errors).toEqual([])
})

test('ml_tree: build a one-question tree with the form controls, see the live score, then Check', async ({ page }) => {
  const { ws } = await openTask(page, 'aw-03-decision-trees', 'first-tree')
  await ws.getByRole('button', { name: 'Ask a question at the top' }).click()
  await ws.getByRole('combobox', { name: 'What to ask about at the top' }).selectOption({ label: 'Pitch' })
  await ws.getByRole('combobox', { name: 'Which one at the top' }).selectOption('dry')
  await ws.getByRole('combobox', { name: 'Answer at Yes' }).selectOption('play')
  await ws.getByRole('combobox', { name: 'Answer at No' }).selectOption('stay')
  await expect(ws.getByRole('meter', { name: 'Training rows' })).toBeVisible()
  await ws.getByText('The tree as text').click()
  await expect(ws.getByRole('list', { name: 'The tree, written out' }).first()).toContainText('Is Pitch dry?')
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
  await expect(ws.getByRole('meter', { name: 'Hidden rows' })).toBeVisible()
})

test('ml_intent: write rules, add examples, compare the two chatbots, then Check', async ({ page }) => {
  const { ws, task } = await openTask(page, 'aw-04-chatbots-rules-or-learning', 'side-by-side')
  for (const [i, rule] of task.solution.rules.slice(0, 3).entries()) {
    await ws.getByRole('button', { name: 'Add a rule' }).click()
    await ws.getByRole('textbox', { name: `Keyword for rule ${i + 1}` }).fill(rule.keyword)
    await ws.getByRole('combobox', { name: `Topic for rule ${i + 1}` }).selectOption(rule.intent)
  }
  for (const [intent, list] of Object.entries(task.solution.examples)) {
    const name = task.spec.intents.find((x) => x.id === intent).name
    const group = ws.getByRole('group', { name })
    for (const [n, phrase] of list.entries()) {
      await group.getByRole('button', { name: 'Add an example' }).click()
      await group.getByRole('textbox').nth(n).fill(phrase)
    }
  }
  await ws.getByRole('textbox', { name: 'Type a question' }).fill('what is for lunch')
  await expect(ws.getByText('Rules say').first()).toBeVisible()
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
  await expect(ws.getByRole('meter', { name: 'Learner (hidden)' })).toBeVisible()
})

test('ai_check: mark every claim and choose how to check, then Check', async ({ page }) => {
  const { ws, task } = await openTask(page, 'aw-05-can-we-trust-ai-answers', 'easy-claims')
  await expect(ws.getByText('Example answer from an AI helper (made up for this lesson)')).toBeVisible()
  const names = { correct: 'Correct', incorrect: 'Incorrect', unknown: "Can't tell" }
  for (const [i, claim] of task.spec.claims.entries()) {
    await ws.getByRole('radiogroup', { name: `Mark claim ${i + 1}` }).getByLabel(names[task.solution.verdicts[claim.id]], { exact: true }).check()
  }
  await ws.getByLabel(task.spec.how.options[task.solution.how.selected[0]]).check()
  await page.getByRole('button', { name: 'Check my work' }).click()
  await expect(page.locator('.results-pass')).toBeVisible({ timeout: 15_000 })
})

// Accessibility: axe finds nothing serious in any of the four workspaces, in the light and the dark theme and in Arabic.
import AxeBuilder from '@axe-core/playwright'
for (const [id, target] of [['aw-02-teach-a-classifier', 'more-examples'], ['aw-03-decision-trees', 'better-tree'], ['aw-04-chatbots-rules-or-learning', 'side-by-side'], ['aw-05-can-we-trust-ai-answers', 'tricky-answer']]) {
  for (const [name, theme, lang] of [['light', 'light', 'en'], ['dark', 'dark', 'en'], ['Arabic', 'light', 'ar']]) {
    test(`axe: ${target} in ${name}`, async ({ page }) => {
      await openTask(page, id, target) // passes the earlier tasks (progress is kept in the page), in English
      await page.evaluate(({ theme: th, lang: lg }) => {
        localStorage.setItem('codelab.prefs.v1', JSON.stringify({ theme: th, sound: false, motion: 'system' }))
        localStorage.setItem('codelab.lang', lg)
      }, { theme, lang })
      await page.reload()
      await page.locator('.task-workspace .ml-ws').waitFor()
      const results = await new AxeBuilder({ page }).include('.task-workspace').withTags(['wcag2a', 'wcag2aa']).analyze()
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
    })
  }
}
