import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FIXTURES } from '../unit/taskFixtures.mjs'
import { Host } from './harness.jsx'

// The teacher's page talks to the server through the adapter: here it is a fake that keeps the board in memory.
const board = vi.hoisted(() => ({ state: null, calls: [] }))
vi.mock('../../src/adapters/challengeAdapter.js', () => ({
  listChallenges: async () => [{ lesson: 'rc-01', lessonTitle: 'Maze escape', taskId: 'shortest-way', taskType: 'robot_grid', metric: 'steps', better: 'lower', instruction: '' }],
  getChallengeBoard: async () => structuredClone(board.state),
  setChallengeBoard: async (cls, lesson, task, patch) => {
    board.calls.push(patch)
    if (patch.hidden !== undefined) board.state.hidden = patch.hidden
    if (patch.reset) { board.state.rows = []; board.state.resetOnMs = Date.now() }
    if (patch.windowStartMs) { board.state.windowStartMs = patch.windowStartMs; board.state.windowEndMs = patch.windowEndMs }
    if (patch.clearWindow) { board.state.windowStartMs = null; board.state.windowEndMs = null }
    return structuredClone(board.state)
  },
}))
const { default: ChallengesPage } = await import('../../src/teacher/ChallengesPage.jsx')

const open = () =>
  render(
    <MemoryRouter initialEntries={['/teacher/class/class-1/challenges']}>
      <Routes><Route path="/teacher/class/:classId/challenges" element={<ChallengesPage />} /></Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  board.calls = []
  board.state = {
    metric: 'steps', better: 'lower', tiers: { bronze: 48, silver: 35, gold: 28 }, students: 4, hidden: false, windowStartMs: null, windowEndMs: null, resetOnMs: null,
    rows: [{ student: 'a@x.test', fullName: 'Asha Rao', score: 28, stars: 3, rank: 1 }, { student: 'b@x.test', fullName: 'Ben Cole', score: 40, stars: 2, rank: 2 }],
  }
})

describe('the teacher challenge board', () => {
  it('shows names, scores and stars to the teacher, with the tiers', async () => {
    open()
    expect(await screen.findByText('Asha Rao')).toBeTruthy()
    expect(screen.getByText('Ben Cole')).toBeTruthy()
    expect(screen.getByText(/Bronze 48 · Silver 35 · Gold 28/)).toBeTruthy()
    const row = screen.getByText('Asha Rao').closest('tr')
    expect(within(row).getByRole('img', { name: '3 of 3 stars' })).toBeTruthy()
  })

  it('hides and shows the class numbers, and asks before a reset', async () => {
    const user = userEvent.setup()
    open()
    await user.click(await screen.findByRole('button', { name: 'Hide the class numbers from students' }))
    await waitFor(() => expect(board.calls[0]).toEqual({ hidden: true }))
    expect(await screen.findByRole('button', { name: 'Show the class numbers to students' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Reset the leaderboard' }))
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    expect(board.calls.length).toBe(1) // nothing happened yet
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Reset the leaderboard' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reset the leaderboard' }))
    await waitFor(() => expect(board.calls.at(-1)).toEqual({ reset: true }))
    expect(await screen.findByText('Nobody has a score yet')).toBeTruthy()
  })

  it('sets and clears a challenge day, and refuses an end that is not after the start', async () => {
    const user = userEvent.setup()
    open()
    const [from, until] = await screen.findAllByLabelText(/Counts (from|until)/)
    await user.type(from, '2026-11-02T09:00')
    await user.type(until, '2026-11-02T08:00')
    await user.click(screen.getByRole('button', { name: 'Save the window' }))
    expect(await screen.findByText('Choose a start and an end, and the end must be after the start.')).toBeTruthy()
    expect(board.calls.length).toBe(0)
    await user.clear(until)
    await user.type(until, '2026-11-02T15:00')
    await user.click(screen.getByRole('button', { name: 'Save the window' }))
    await waitFor(() => expect(board.calls[0].windowEndMs - board.calls[0].windowStartMs).toBe(6 * 3_600_000))
    expect(await screen.findByText(/Challenge day is on/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Remove the window' }))
    await waitFor(() => expect(board.calls.at(-1)).toEqual({ clearWindow: true }))
  })
})

describe('what a student sees of a challenge', () => {
  const { spec, solution } = FIXTURES.robot_sumo
  const user = () => userEvent.setup()

  it('before checking: what is measured and which way is better, never the tiers; after a pass: the stars and the marks', async () => {
    const u = user()
    render(<Host type="robot_sumo" spec={spec} initial={{ mode: 'text', text: 'wait(1)\n' }} />)
    expect(screen.getByText(/The score is your total time of all matches\. Lower is better\./)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Bronze|Silver|Gold|bronze/)
    await u.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(await screen.findByText(/Meet every goal to see the Bronze, Silver and Gold marks/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Bronze 40|: 40 s/)
  })

  it('a passing sumo program earns its stars and shows the three marks, and the opponents are named once passed', async () => {
    const u = user()
    render(<Host type="robot_sumo" spec={spec} initial={solution} />)
    await u.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(await screen.findByRole('img', { name: /of 3 stars/ }, { timeout: 15000 })).toBeTruthy()
    expect(screen.getByText(/Bronze: 40 s/)).toBeTruthy()
    expect(screen.getByText(/Opponent 1: you won in/)).toBeTruthy()
  }, 30000)
})
