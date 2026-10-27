import { useState } from 'react'
import { render, screen, waitFor, within, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FIXTURES } from '../unit/taskFixtures.mjs'
import { Host, answerOf, resultOf } from './harness.jsx'
import NavGraph from '../../src/tasks/nav/NavGraph.jsx'
import { runProgram, parseText } from '../../src/tasks/checkers/nav/index.js'

const { spec, solution } = FIXTURES.robot_nav

describe('robot_nav', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows the arena, the sensor dashboard and the goals, but nothing about the hidden worlds', () => {
    const { container } = render(<Host type="robot_nav" spec={spec} initial={{ mode: 'text', text: '' }} />)
    expect(screen.getByRole('img', { name: /Robot arena, 240 by 100 centimetres/ })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Sensor readings' })).toBeTruthy()
    expect(screen.getByText('Stop between 15 and 25 cm from the wall ahead')).toBeTruthy()
    expect(screen.getByText(/also work in 2 other places/)).toBeTruthy()
    expect(container.innerHTML).not.toContain('Short room')
    expect(container.querySelector('a, img, iframe, script')).toBeNull()
  })

  it('Step runs the program for a moment and says where the robot is; Reset brings it back', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_nav" spec={spec} initial={{ mode: 'text', text: 'drive(60)\nwait(5)\n' }} />)
    const time = () => screen.getByRole('group', { name: 'Sensor readings' }).querySelector('.nav-time-num').textContent
    expect(time()).toBe('0.0')
    await user.click(screen.getByRole('button', { name: 'Step' }))
    expect(Number(time())).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(time()).toBe('0.0')
  })

  it('shows a friendly, line-numbered error for a typo and does not run it', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_nav" spec={spec} initial={{ mode: 'text', text: 'drive(60)\nset_spede(1, 2)\n' }} />)
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText("line 2: I don't know the word 'set_spede'. Did you mean set_speed?")).toBeTruthy()
  })

  it('plays the run, then says in plain words how it ended and offers a replay slider', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_nav" spec={spec} initial={{ mode: 'text', text: 'move(30)\n' }} />)
    await user.click(screen.getByRole('button', { name: 'Run' }))
    await user.click(screen.getByRole('button', { name: '4×' }))
    expect(await screen.findByText(/The program finished at/, {}, { timeout: 6000 })).toBeTruthy()
    expect(screen.getByRole('slider', { name: /Replay/ })).toBeTruthy()
  })

  it('says where and why the robot hit the wall', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_nav" spec={spec} initial={{ mode: 'text', text: 'drive(100)\nwait(30)\n' }} />)
    await user.click(screen.getByRole('button', { name: '4×' }))
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText(/Your robot got stuck at/, {}, { timeout: 9000 })).toBeTruthy()
  })

  it('keyboard: Space runs, a full stop steps, R resets, plus changes the speed', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_nav" spec={spec} initial={{ mode: 'text', text: 'drive(60)\nwait(5)\n' }} />)
    const arena = screen.getByTestId('nav-arena')
    arena.focus()
    await user.keyboard('+')
    expect(screen.getByRole('button', { name: '2×' }).getAttribute('aria-pressed')).toBe('true')
    await user.keyboard('r')
    await user.keyboard('.')
    const time = Number(screen.getByRole('group', { name: 'Sensor readings' }).querySelector('.nav-time-num').textContent)
    expect(time).toBeGreaterThan(0)
  })

  it('reduced motion: the replay jumps in steps instead of gliding', async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<Host type="robot_nav" spec={spec} initial={{ mode: 'text', text: 'drive(60)\nwait(5)\nstop()\n' }} />)
    await user.click(screen.getByRole('button', { name: 'Run' }))
    const time = () => Number(screen.getByRole('group', { name: 'Sensor readings' }).querySelector('.nav-time-num').textContent)
    await act(async () => { vi.advanceTimersByTime(50) }) // the run starts
    expect(time()).toBeLessThan(0.3) // nothing glides: the first jump has not happened yet
    await act(async () => { vi.advanceTimersByTime(450) })
    const first = time()
    expect(first).toBeGreaterThanOrEqual(0.4) // half a second of robot time in one jump
    await act(async () => { vi.advanceTimersByTime(450) })
    expect(time() - first).toBeGreaterThanOrEqual(0.4)
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('Check marks the goals and every world, hidden ones only by how they failed', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_nav" spec={spec} initial={{ mode: 'text', text: 'drive(60)\nwait(10.9)\nstop()\n' }} />)
    await user.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(resultOf(screen).passed).toBe(false)
    expect(await screen.findByText(/This world: worked/)).toBeTruthy()
    expect(screen.getAllByText(/Hidden world \d: /).length).toBe(2)
  })

  it('the canonical solution passes, and a mixed-mode task moves between text and blocks', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_nav" spec={spec} initial={solution} />)
    await user.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(resultOf(screen).passed).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Blocks' }))
    await waitFor(() => expect(answerOf(screen).mode).toBe('blocks'))
    await user.click(screen.getByRole('button', { name: 'Python text' }))
    expect(answerOf(screen).text).toContain('while distance() > 24:')
  })
})

describe('the graph tab', () => {
  const world = { width: 300, height: 100, start: { x: 20, y: 50, heading: 90 }, robot: { sensors: { distance: ['front'], line: ['left', 'right'] } }, maxTime: 10 }
  const run = runProgram(parseText('drive(50)\nwait(2)\nstop()\n').program, world)

  it('draws one plot per unit, names each reading, and gives the numbers as a table', async () => {
    const user = userEvent.setup()
    const Wrapper = () => {
      const [sel, setSel] = useState(['distance', 'vl', 'vr'])
      return <NavGraph world={run.world} frames={run.frames} available={['distance', 'line_left', 'line_right', 'vl', 'vr']} selected={sel} onSelect={setSel} />
    }
    render(<Wrapper />)
    expect(screen.getAllByRole('img').length).toBe(2) // distance plot and wheel plot
    await user.click(screen.getByLabelText('Distance ahead (cm)'))
    expect(screen.getAllByRole('img').length).toBe(1)
    await user.click(screen.getByText('Show as numbers'))
    const table = screen.getByRole('table')
    expect(within(table).getByText('Left wheel speed')).toBeTruthy()
    expect(within(table).getAllByRole('row').length).toBe(3)
  })

  it('on a lonely tab with no run yet it tells you to run first', () => {
    render(<NavGraph world={run.world} frames={[]} available={['vl']} selected={['vl']} onSelect={() => {}} />)
    expect(screen.getByText('Run the program first, then the graph appears.')).toBeTruthy()
  })
})

