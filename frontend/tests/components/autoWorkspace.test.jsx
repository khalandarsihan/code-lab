import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it } from 'vitest'
import { FIXTURES } from '../unit/taskFixtures.mjs'
import { Host, answerOf, resultOf } from './harness.jsx'
import FlowchartView from '../../src/tasks/FlowchartView.jsx'
import { preloadTaskWorkspace } from '../../src/tasks/TaskWorkspace.jsx'

beforeAll(async () => { await preloadTaskWorkspace('automation') })

const { spec, solution } = FIXTURES.automation
const SOLVED = { mode: 'text', text: solution.text }

describe('automation', () => {
  it('shows the machine, the gauges, the machines in words and the goals, but nothing about the hidden situations', () => {
    const { container } = render(<Host type="automation" spec={spec} initial={{ mode: 'text', text: '' }} />)
    expect(screen.getByRole('timer', { name: 'Time since the start of the run' })).toBeTruthy() // a one-hour run shows a stopwatch
    expect(screen.getByRole('meter', { name: 'temperature' })).toBeTruthy()
    expect(screen.getByRole('list', { name: 'The machines and what they are doing' })).toBeTruthy()
    expect(screen.getByText(/Keep the temperature between 20 and 26 °C for at least 80 percent of the time/)).toBeTruthy()
    expect(screen.getByText(/also work in 2 other situations you cannot see/)).toBeTruthy()
    expect(container.innerHTML).not.toContain('colder day')
    expect(container.innerHTML).not.toContain('cold start')
    expect(container.querySelector('a, img, iframe, script')).toBeNull()
  })

  it('says in friendly words that a machine name is wrong, and does not run the program', async () => {
    const user = userEvent.setup()
    render(<Host type="automation" spec={spec} initial={{ mode: 'text', text: 'while True:\n    turn_on("heeter")\n' }} />)
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText(/line 2: There is no machine called "heeter"/)).toBeTruthy()
  })

  it('a typo in the language gives a line-numbered error', async () => {
    const user = userEvent.setup()
    render(<Host type="automation" spec={spec} initial={{ mode: 'text', text: 'turn_onn("heater")\n' }} />)
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText("line 1: I don't know the word 'turn_onn'. Did you mean turn_on?")).toBeTruthy()
  })

  it('Step runs to the next interesting moment and Reset brings the clock back', async () => {
    const user = userEvent.setup()
    render(<Host type="automation" spec={spec} initial={SOLVED} />)
    const clock = () => screen.getByRole('timer').querySelector('.auto-clock-time').textContent
    expect(clock()).toBe('00:00')
    await user.click(screen.getByRole('button', { name: 'Step' }))
    expect(clock()).not.toBe('00:00')
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(clock()).toBe('00:00')
  })

  it('plays the run, explains it in plain words, offers a replay slider and Check passes', async () => {
    const user = userEvent.setup()
    render(<Host type="automation" spec={spec} initial={SOLVED} />)
    await user.click(screen.getByRole('button', { name: '8×' }))
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText(/The temperature was in its safe range \d+ percent of the time/, {}, { timeout: 9000 })).toBeTruthy()
    expect(screen.getByText(/The temperature started below 20 °C\./)).toBeTruthy()
    expect(screen.getByRole('slider', { name: /Replay/ })).toBeTruthy()
    expect(answerOf(screen).metrics.end).toBe('complete')
    await user.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(resultOf(screen).passed).toBe(true)
    expect((await screen.findAllByText('✓')).length).toBeGreaterThan(2)
  })

  it('a flickering program fails the switches goal and the page says which goal', async () => {
    const user = userEvent.setup()
    render(<Host type="automation" spec={spec} initial={{ mode: 'text', text: 'while True:\n    if read_sensor("temperature") < 22:\n        turn_on("heater")\n    else:\n        turn_off("heater")\n' }} />)
    await user.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(resultOf(screen).passed).toBe(false)
    expect(screen.getAllByText('✗').length).toBeGreaterThan(0)
  })

  it('keyboard: Space runs, a full stop steps, R resets, plus changes the speed', async () => {
    const user = userEvent.setup()
    render(<Host type="automation" spec={spec} initial={SOLVED} />)
    const scene = screen.getByTestId('auto-scene')
    scene.focus()
    await user.keyboard('+')
    expect(screen.getByRole('button', { name: '2×', pressed: true })).toBeTruthy()
    await user.keyboard('.')
    expect(screen.getByRole('timer').querySelector('.auto-clock-time').textContent).not.toBe('00:00')
    await user.keyboard('r')
    expect(screen.getByRole('timer').querySelector('.auto-clock-time').textContent).toBe('00:00')
    expect(scene.getAttribute('aria-keyshortcuts')).toContain('Space')
  })
})

describe('trace_table', () => {
  const { spec: tspec, solution: tsol } = FIXTURES.trace_table
  it('shows the program with line numbers, the empty grid and no computed values', () => {
    const { container } = render(<Host type="trace_table" spec={tspec} />)
    expect(screen.getByRole('table', { name: 'Trace table' })).toBeTruthy()
    expect(screen.getAllByRole('textbox').length).toBe(14) // 7 steps x 2 variables
    expect(container.querySelector('.tt-code').getAttribute('dir') ?? 'ltr').toBe('ltr')
    expect(container.querySelector('a, img, iframe, script')).toBeNull()
    expect(screen.getAllByRole('textbox').every((i) => i.value === '')).toBe(true)
  })

  it('is filled with the keyboard (Enter moves down, arrows move across) and Check marks each cell right or wrong', async () => {
    const user = userEvent.setup()
    render(<Host type="trace_table" spec={tspec} />)
    const boxes = screen.getAllByRole('textbox')
    await user.click(boxes[0])
    await user.keyboard('0{Enter}')
    expect(document.activeElement).toBe(boxes[2]) // the next row, same column
    await user.keyboard('9{ArrowRight}')
    expect(answerOf(screen).cells['0.total']).toBe('0')
    expect(answerOf(screen).cells['1.total']).toBe('9')
    await user.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(resultOf(screen).passed).toBe(false)
    expect(await screen.findByText(/boxes are not right yet/)).toBeTruthy()
    expect(document.querySelectorAll('.tt-table td.is-ok').length).toBeGreaterThan(0)
    expect(document.querySelectorAll('.tt-table td.is-bad').length).toBeGreaterThan(0)
  })

  it('the canonical table is right', async () => {
    const user = userEvent.setup()
    render(<Host type="trace_table" spec={tspec} initial={tsol} />)
    await user.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(resultOf(screen).passed).toBe(true)
    expect(await screen.findByText('Every box is right. Well done!')).toBeTruthy()
  })
})

describe('flowchart renderer', () => {
  const figure = {
    type: 'flowchart', title: 'The fan',
    nodes: [{ id: 's', type: 'start', text: 'Start' }, { id: 'r', type: 'input', text: 'Read temperature' }, { id: 'd', type: 'decision', text: 'Above 28?' }, { id: 'on', type: 'process', text: 'Fan on' }, { id: 'off', type: 'process', missing: 'A' }, { id: 'e', type: 'end', text: 'End' }],
    edges: [{ from: 's', to: 'r' }, { from: 'r', to: 'd' }, { from: 'd', to: 'on', label: 'Yes' }, { from: 'd', to: 'off', label: 'No' }, { from: 'on', to: 'e' }, { from: 'off', to: 'e' }],
  }
  it('draws an image with a title and offers the same chart as a numbered list', async () => {
    const user = userEvent.setup()
    const { container } = render(<FlowchartView figure={figure} />)
    expect(screen.getByRole('img', { name: 'The fan' })).toBeTruthy()
    expect(container.querySelectorAll('.fc-node').length).toBe(6)
    expect(container.querySelector('.fc-node.is-missing')).toBeTruthy()
    await user.click(screen.getByText('Read this flowchart as a list'))
    expect(screen.getByText(/box A \(missing/)).toBeTruthy()
    expect(screen.getByText(/if Yes, go to step/)).toBeTruthy()
    expect(container.querySelector('a, iframe, script, foreignObject')).toBeNull()
  })
})
