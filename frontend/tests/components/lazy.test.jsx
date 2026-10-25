import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { LazyBoundary, lazyComponent } from '../../src/ui/lazy.jsx'

describe('parts of the app that are fetched when first needed', () => {
  it('shows a placeholder, then the component, and renders at once the next time', async () => {
    let release
    const Late = lazyComponent(() => new Promise((resolve) => { release = () => resolve({ default: ({ name }) => <p>Hello {name}</p> }) }))
    let unmount
    await act(async () => { unmount = render(<LazyBoundary><Late name="Bit" /></LazyBoundary>).unmount })
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeTruthy()
    await act(async () => release())
    expect(await screen.findByText('Hello Bit')).toBeTruthy()
    unmount()
    await act(async () => { render(<LazyBoundary><Late name="again" /></LazyBoundary>) })
    expect(screen.getByText('Hello again')).toBeTruthy() // no placeholder the second time
  })

  it('says what went wrong when the file cannot be fetched, and tries again on request', async () => {
    let attempts = 0
    const Flaky = lazyComponent(async () => {
      attempts += 1
      if (attempts === 1) throw new Error('Failed to fetch')
      return { default: () => <p>It worked</p> }
    })
    const user = userEvent.setup()
    await act(async () => { render(<LazyBoundary><Flaky /></LazyBoundary>) })
    expect(await screen.findByText(/Failed to fetch/)).toBeTruthy()
    await act(async () => { await user.click(screen.getByRole('button', { name: /try again/i })) })
    await waitFor(() => expect(screen.getByText('It worked')).toBeTruthy())
    expect(attempts).toBe(2)
  })
})
