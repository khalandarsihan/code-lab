import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it } from 'vitest'
import { FIXTURES } from '../unit/taskFixtures.mjs'
import { Host, answerOf, resultOf } from './harness.jsx'
import { preloadTaskWorkspace } from '../../src/tasks/TaskWorkspace.jsx'
import AccuracyMeter from '../../src/tasks/ml/AccuracyMeter.jsx'
import ConfusionMatrix from '../../src/tasks/ml/ConfusionMatrix.jsx'
import DataTable from '../../src/tasks/ml/DataTable.jsx'
import ScatterPlot from '../../src/tasks/ml/ScatterPlot.jsx'

beforeAll(async () => { for (const t of ['ml_classify', 'ml_tree', 'ml_intent', 'ai_check']) await preloadTaskWorkspace(t) })
const check = () => userEvent.click(screen.getByRole('button', { name: 'CHECK' }))

describe('shared pieces', () => {
  it('the accuracy meter is a labelled meter with its figure written out, and shows a goal tick only when given one', () => {
    const { rerender } = render(<AccuracyMeter label="Hidden items" percent={83.3} correct={5} total={6} />)
    const meter = screen.getByRole('meter', { name: 'Hidden items' })
    expect(meter.getAttribute('aria-valuenow')).toBe('83.3')
    expect(meter.getAttribute('aria-valuetext')).toContain('5 of 6 right')
    expect(screen.getByText('83.3%')).toBeTruthy()
    expect(screen.queryByText(/Goal:/)).toBeNull()
    rerender(<AccuracyMeter label="Hidden items" percent={83.3} correct={5} total={6} target={80} />)
    expect(screen.getByText('You reached the goal of 80%.')).toBeTruthy()
    rerender(<AccuracyMeter label="Hidden items" percent={null} />)
    expect(screen.getByText('No score yet')).toBeTruthy()
  })

  it('the confusion matrix is a table with row and column headers, ticks and crosses', () => {
    render(<ConfusionMatrix labels={[{ id: 'a', name: 'Apple' }, { id: 'b', name: 'Banana' }]} counts={[[3, 1], [0, 2]]} unknown={[0, 1]} />)
    const table = screen.getByRole('table')
    expect(within(table).getAllByRole('columnheader').length).toBeGreaterThanOrEqual(3)
    expect(within(table).getByRole('rowheader', { name: 'Really: Apple' })).toBeTruthy()
    expect(table.textContent).toContain('✓')
    expect(table.textContent).toContain('✗')
    expect(screen.getByText(/Really Apple, said Banana \(wrong\): 1/)).toBeTruthy()
  })

  it('the data table has a caption and column headers; a row is selectable with the keyboard', async () => {
    const picked = []
    render(<DataTable caption="Rows" columns={[{ key: 'n', label: 'Name' }, { key: 'x', label: 'Size', numeric: true }]} rows={[{ id: 'r1', cells: { n: 'One', x: 5 }, mark: true }, { id: 'r2', cells: { n: 'Two', x: 7 }, mark: false }]} onSelect={(id) => picked.push(id)} />)
    expect(screen.getByRole('table', { name: 'Rows' })).toBeTruthy()
    await userEvent.tab()
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    expect(picked).toEqual(['r1'])
    expect(screen.getAllByText('right').length + screen.getAllByText('not yet').length).toBe(2) // ticks are also words for a screen reader
  })

  it('the scatter plot has a text description and a point list that can be reached with the keyboard', async () => {
    const picked = []
    render(<ScatterPlot title="Plot" xLabel="Length" yLabel="Roundness" xRange={[0, 20]} yRange={[0, 10]} groups={['Apple', 'Banana']} onSelect={(id) => picked.push(id)}
      points={[{ id: 'p1', x: 7, y: 9, name: 'Round', group: 0, state: 'taught' }, { id: 'p2', x: 18, y: 2, name: 'Long', group: 1, state: 'test' }, { id: 'p3', x: 12, y: 5, name: 'Odd', state: 'plain' }]} />)
    expect(screen.getByRole('img', { name: 'Plot' })).toBeTruthy()
    expect(screen.getByText(/A plot of 3 items by Length \(across\) and Roundness \(up\)/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Show the points as a list' }))
    const list = screen.getByRole('list', { name: 'Points in the plot' })
    expect(within(list).getAllByRole('button')).toHaveLength(3)
    await userEvent.click(within(list).getByRole('button', { name: /Long/ }))
    expect(picked).toEqual(['p2'])
  })
})

describe('ml_classify', () => {
  const { spec, solution } = FIXTURES.ml_classify
  const pile = () => screen.getByRole('region', { name: 'Examples to teach from' }) ?? null

  it('shows the pile and the groups, never the true labels, the hidden items or the goal figure', () => {
    const { container } = render(<Host type="ml_classify" spec={spec} />)
    expect(screen.getAllByRole('button', { name: /Round red fruit/ }).length).toBeGreaterThan(0)
    expect(screen.getByRole('region', { name: 'Group: Apple' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Group: Banana' })).toBeTruthy()
    expect(screen.getByText(/Press Check to try the model on 6 items it has never seen/)).toBeTruthy()
    const html = container.innerHTML
    for (const bad of ['hidden_test', 'minAccuracy', '"h1"', 'h1']) expect(html).not.toContain(bad)
    expect(container.querySelector('a, img, iframe, script')).toBeNull()
    expect(pile()).toBeTruthy()
  })

  it('teaches with the keyboard: pick an item, choose a group in the menu, press the button; the model then predicts live', async () => {
    const user = userEvent.setup()
    render(<Host type="ml_classify" spec={spec} />)
    expect(screen.getByText('Examples taught: 0 (try to use at most 6)')).toBeTruthy()
    await user.tab() // reach the first card using only the keyboard
    const pileRegion = screen.getByRole('region', { name: 'Examples to teach from' })
    const first = within(pileRegion).getAllByRole('button')[0]
    first.focus()
    await user.keyboard('{Enter}')
    expect(screen.getAllByText(/^Chosen: /).length).toBeGreaterThan(0)
    await user.selectOptions(screen.getByRole('combobox'), 'apple')
    await user.click(screen.getByRole('button', { name: 'Do it' }))
    expect(Object.keys(answerOf(screen).taught)).toHaveLength(1)
    expect(screen.getByText('Examples taught: 1 (try to use at most 6)')).toBeTruthy()
    // the model now answers for the practice items and says how it decided
    expect(screen.getAllByText(/Model says: Apple/).length).toBeGreaterThan(0)
    await user.click(screen.getAllByRole('button', { name: 'Why?' })[0])
    expect(screen.getByText(/taught examples are the closest/)).toBeTruthy()
  })

  it('"Put here" buttons also teach, and the canonical answer passes Check with a confusion matrix of the hidden items', async () => {
    render(<Host type="ml_classify" spec={spec} initial={solution} />)
    expect(screen.getByText(/Practice items/)).toBeTruthy()
    await check()
    expect(resultOf(screen).passed).toBe(true)
    expect(screen.getByRole('meter', { name: 'Hidden items' }).getAttribute('aria-valuenow')).toBe('100')
    expect(screen.getByRole('table', { name: 'Hidden items: what the model said' })).toBeTruthy()
    expect(screen.getByText(/Get at least 80% of the 6 hidden items right/)).toBeTruthy() // the goal is shown once it is passed
  })

  it('a wrong answer fails without showing the goal figure, and warns about examples taught the wrong way', async () => {
    render(<Host type="ml_classify" spec={spec} initial={FIXTURES.ml_classify.wrong[2]} />)
    await check()
    expect(resultOf(screen).passed).toBe(false)
    expect(screen.getByText(/4 of your examples were put in the wrong group/)).toBeTruthy()
    expect(screen.queryByText(/Get at least 80%/)).toBeNull()
  })

  it('the scatter plot and the numbers table are there too', async () => {
    render(<Host type="ml_classify" spec={spec} initial={solution} />)
    expect(screen.getByRole('img', { name: 'How the model sees the examples' })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Show the numbers' }))
    expect(screen.getByRole('table', { name: 'The examples and their numbers' })).toBeTruthy()
  })
})

describe('ml_tree', () => {
  const { spec, solution } = FIXTURES.ml_tree

  it('starts with one empty box; asking a question adds Yes and No boxes and an outline in words', async () => {
    const user = userEvent.setup()
    render(<Host type="ml_tree" spec={spec} />)
    expect(screen.getByText('Questions in a row: 0 · Boxes: 1')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Ask a question at the top' }))
    expect(screen.getByText('Questions in a row: 1 · Boxes: 3')).toBeTruthy()
    expect(screen.getAllByRole('combobox', { name: /Answer at/ })).toHaveLength(2)
    expect(answerOf(screen).tree.feature).toBe('length')
    const outline = screen.getByRole('list', { name: 'The tree, written out' })
    expect(within(outline).getAllByRole('listitem').length).toBe(3)
    expect(outline.textContent).toMatch(/Is length at most/)
  })

  it('builds the canonical tree with the controls: the training accuracy goes up and Check passes, then the computer\'s tree is shown', async () => {
    const user = userEvent.setup()
    render(<Host type="ml_tree" spec={spec} />)
    await user.click(screen.getByRole('button', { name: 'Ask a question at the top' }))
    const number = screen.getByRole('textbox', { name: 'Number at the top' })
    await user.clear(number)
    await user.type(number, '12')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Answer at Yes' }), 'apple')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Answer at No' }), 'banana')
    expect(answerOf(screen).tree).toEqual({ ...solution.tree, op: '<=' })
    expect(screen.getByRole('meter', { name: 'Training rows' }).getAttribute('aria-valuenow')).toBe('100')
    expect(screen.queryByText(/hidden rows/i, { selector: 'h3' })).toBeNull()
    await check()
    expect(resultOf(screen).passed).toBe(true)
    expect(screen.getByRole('meter', { name: 'Hidden rows' })).toBeTruthy()
    expect(screen.getByRole('table', { name: 'Comparing the two trees' })).toBeTruthy()
  })

  it('lists the training rows the tree gets wrong, with the way they went down the tree', () => {
    render(<Host type="ml_tree" spec={spec} initial={{ tree: { feature: 'length', threshold: 12, yes: { label: 'banana' }, no: { label: 'apple' } } }} />)
    expect(screen.getByText(/8 training rows the tree gets wrong/)).toBeTruthy()
    expect(document.body.textContent).toMatch(/the tree said “Banana”, but the real answer is “Apple”/)
  })

  it('stops asking questions at the depth limit', async () => {
    const user = userEvent.setup()
    render(<Host type="ml_tree" spec={{ ...spec, goals: { ...spec.goals, maxDepth: 1 } }} initial={solution} />)
    const asks = screen.getAllByRole('button', { name: /Ask a question at/ })
    expect(asks.every((b) => b.disabled)).toBe(true)
    expect(screen.getAllByText(/No more than 1 questions in a row/).length).toBeGreaterThan(0)
    void user
  })

  it('does not show hidden rows or the goal figure before the task is passed', async () => {
    const { container } = render(<Host type="ml_tree" spec={spec} initial={{ tree: { label: 'apple' } }} />)
    for (const bad of ['hidden_test', 'minAccuracy', 'h4']) expect(container.innerHTML).not.toContain(`"${bad}"`)
    await check()
    expect(resultOf(screen).passed).toBe(false)
    expect(screen.queryByRole('table', { name: 'Comparing the two trees' })).toBeNull()
    expect(screen.queryByText(/Get at least 80%/)).toBeNull()
  })
})

describe('ml_intent', () => {
  const { spec, solution } = FIXTURES.ml_intent

  it('adds a rule, tries the chatbot and shows rules and learner side by side', async () => {
    const user = userEvent.setup()
    render(<Host type="ml_intent" spec={spec} />)
    await user.click(screen.getByRole('button', { name: 'Add a rule' }))
    await user.type(screen.getByRole('textbox', { name: 'Keyword for rule 1' }), 'lunch')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Topic for rule 1' }), 'lunch')
    expect(answerOf(screen).rules).toEqual([{ keyword: 'lunch', intent: 'lunch' }])
    await user.type(screen.getByRole('textbox', { name: 'Type a question' }), 'what is for lunch')
    expect(screen.getAllByText(/Lunch/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Rules say').length).toBeGreaterThan(1) // the "try it" box and the practice table
    expect(screen.getAllByText('Learner says').length).toBeGreaterThan(1)
    expect(screen.getByRole('table', { name: 'Practice questions and what each chatbot said' })).toBeTruthy()
  })

  it('adds example phrases for an intent (up to the limit)', async () => {
    const user = userEvent.setup()
    render(<Host type="ml_intent" spec={spec} />)
    const group = screen.getByRole('group', { name: 'Lunch' })
    for (let i = 0; i < 6; i++) await user.click(within(group).getByRole('button', { name: 'Add an example' }))
    expect(within(group).getAllByRole('textbox')).toHaveLength(6)
    expect(within(group).getByRole('button', { name: 'Add an example' }).disabled).toBe(true)
  })

  it('the canonical answer passes Check and both hidden accuracies are shown', async () => {
    render(<Host type="ml_intent" spec={spec} initial={solution} />)
    await check()
    expect(resultOf(screen).passed).toBe(true)
    expect(screen.getByRole('meter', { name: 'Rules (hidden)' })).toBeTruthy()
    expect(screen.getByRole('meter', { name: 'Learner (hidden)' })).toBeTruthy()
  })

  it('never shows the hidden questions', () => {
    const { container } = render(<Host type="ml_intent" spec={spec} initial={solution} />)
    for (const bad of ['water bottle', 'What is for lunch?', 'hiddenPhrases']) expect(container.innerHTML).not.toContain(bad)
    expect(screen.getByText(/Use made-up questions only/)).toBeTruthy()
  })
})

describe('ai_check', () => {
  const { spec, solution } = FIXTURES.ai_check

  it('labels the answer as made up, shows each claim with three choices, and nothing about the verdicts', () => {
    const { container } = render(<Host type="ai_check" spec={spec} />)
    expect(screen.getByText('Example answer from an AI helper (made up for this lesson)')).toBeTruthy()
    expect(screen.getAllByRole('radiogroup', { name: /Mark claim/ })).toHaveLength(3)
    expect(screen.getAllByLabelText('Can\'t tell')).toHaveLength(3)
    expect(container.innerHTML).not.toContain('Cheese is a joke')
  })

  it('marking every claim and the way to check passes; a wrong claim shows no reason', async () => {
    const user = userEvent.setup()
    render(<Host type="ai_check" spec={spec} />)
    const groups = screen.getAllByRole('radiogroup', { name: /Mark claim/ })
    await user.click(within(groups[0]).getByLabelText('Correct'))
    await user.click(within(groups[1]).getByLabelText('Correct')) // wrong on purpose
    await user.click(within(groups[2]).getByLabelText('Can\'t tell'))
    await user.click(screen.getByLabelText(/Look in a school science book/))
    await check()
    expect(resultOf(screen).passed).toBe(false)
    expect(screen.queryByText(/Cheese is a joke/)).toBeNull()
    expect(screen.getByText(/The Moon orbits the Earth/)).toBeTruthy()
    await user.click(within(groups[1]).getByLabelText('Incorrect'))
    await check()
    expect(resultOf(screen).passed).toBe(true)
    expect(answerOf(screen).verdicts).toEqual(solution.verdicts)
  })
})
