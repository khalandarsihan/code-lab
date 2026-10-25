import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Mascot, { MOODS } from '../../src/mascot/Mascot.jsx'
import BadgeShelf from '../../src/rewards/BadgeShelf.jsx'
import LevelPath from '../../src/rewards/LevelPath.jsx'
import StarRow from '../../src/rewards/StarRow.jsx'

const options = vi.hoisted(() => ({ calls: [], fail: false }))
vi.mock('../../src/adapters/courseAdapter.js', () => ({
  setClassOptions: async (name, patch) => {
    options.calls.push([name, patch])
    if (options.fail) throw new Error('offline')
    return { rewardsEnabled: patch.rewardsEnabled ?? true, soundAllowed: patch.soundAllowed ?? true }
  },
}))
const { default: ClassOptions } = await import('../../src/teacher/ClassOptions.jsx')

describe('Bit the robot', () => {
  it('has every mood, is hidden from screen readers unless it says something, and uses no outside images', () => {
    for (const mood of MOODS) {
      const { container, unmount } = render(<Mascot mood={mood} />)
      const svg = container.querySelector('svg')
      expect(svg.getAttribute('aria-hidden')).toBe('true')
      expect(svg.classList.contains(`is-${mood}`)).toBe(true)
      expect(container.querySelector('image, foreignObject, script')).toBeNull()
      unmount()
    }
    render(<Mascot mood="cheer" label="Bit cheers" />)
    expect(screen.getByRole('img', { name: 'Bit cheers' })).toBeTruthy()
  })

  it('falls back to happy for a mood it does not know', () => {
    const { container } = render(<Mascot mood="furious" />)
    expect(container.querySelector('svg').classList.contains('is-happy')).toBe(true)
  })
})

describe('stars, the level path and the badge shelf', () => {
  it('reads the stars out as "2 of 3 stars"', () => {
    render(<StarRow value={2} />)
    expect(screen.getByRole('img', { name: '2 of 3 stars' })).toBeTruthy()
  })

  it('marks the level the student is on, and the ones before it as done', () => {
    render(<LevelPath level={{ level: 3 }} />)
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(10)
    expect(items[2].getAttribute('aria-current')).toBe('step')
    expect(within(items[0]).getByText(/done/)).toBeTruthy()
    expect(within(items[2]).getByText(/you are here/)).toBeTruthy()
    expect(items[3].getAttribute('aria-current')).toBeNull()
  })

  it('shows earned badges in colour and the rest locked, with how to earn them', () => {
    render(<BadgeShelf badges={[{ badge: 'first-task', ref: null }, { badge: 'course', ref: 'web-basics' }]} courseTitles={{ 'web-basics': 'Web Basics' }} />)
    const first = screen.getByText('First step').closest('li')
    expect(first.className).toContain('is-earned')
    expect(within(first).getByText('Earned')).toBeTruthy()
    expect(screen.getByText('Finished Web Basics')).toBeTruthy()
    const locked = screen.getByText('Fifty tasks').closest('li')
    expect(locked.className).toContain('is-locked')
    expect(within(locked).getByText('Not earned yet')).toBeTruthy()
    expect(within(locked).getByText('Pass 50 tasks.')).toBeTruthy()
  })

  it('a course badge that is not earned yet has a plain name, not a made-up course', () => {
    render(<BadgeShelf badges={[]} />)
    expect(screen.getByText('Course finished')).toBeTruthy()
  })
})

describe('the teacher switches for a class', () => {
  beforeEach(() => {
    options.calls = []
    options.fail = false
  })

  it('saves a switch at once and says so', async () => {
    const user = userEvent.setup()
    render(<ClassOptions cls={{ name: 'class-1', rewardsEnabled: true, soundAllowed: true }} />)
    await user.click(screen.getByRole('checkbox', { name: /Show stars, badges and levels/ }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Saved.'))
    expect(options.calls).toEqual([['class-1', { rewardsEnabled: false }]])
    expect(screen.getByRole('checkbox', { name: /Show stars, badges and levels/ }).checked).toBe(false)
    expect(screen.getByRole('checkbox', { name: /Allow sound effects/ }).checked).toBe(true)
  })

  it('puts the switch back and says what went wrong when saving fails', async () => {
    options.fail = true
    const user = userEvent.setup()
    render(<ClassOptions cls={{ name: 'class-1', rewardsEnabled: true, soundAllowed: true }} />)
    await user.click(screen.getByRole('checkbox', { name: /Allow sound effects/ }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Could not save: offline'))
    expect(screen.getByRole('checkbox', { name: /Allow sound effects/ }).checked).toBe(true)
  })
})
