import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../../src/i18n/index.js'
import ParentTipsPage from '../../src/pages/ParentTipsPage.jsx'
import { hasTipSheet } from '../../src/pages/parentTips.js'
import RichText from '../../src/tasks/RichText.jsx'

const page = (lesson) =>
  render(
    <MemoryRouter initialEntries={[`/course/cyber-safety/lesson/${lesson}/parent-tips`]}>
      <Routes>
        <Route path="/course/:slug/lesson/:lessonId/parent-tips" element={<ParentTipsPage />} />
      </Routes>
    </MemoryRouter>,
  )

describe('parent tip sheet page', () => {
  it('shows the English sheet with a print button and a way back', async () => {
    page('cs-01-strong-passwords')
    expect(screen.getByRole('heading', { level: 1, name: /Tips for parents: strong passwords/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Back to the lesson/ })).toHaveAttribute('href', '/course/cyber-safety/lesson/cs-01-strong-passwords')
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    await userEvent.click(screen.getByRole('button', { name: /Print this page/ }))
    expect(print).toHaveBeenCalled()
    expect(screen.getByRole('article')).toHaveAttribute('lang', 'en')
  })
  it('shows the Arabic sheet right to left when the language is Arabic', async () => {
    await i18n.changeLanguage('ar')
    page('cs-01-strong-passwords')
    const sheet = screen.getByRole('article')
    expect(sheet).toHaveAttribute('lang', 'ar')
    expect(sheet).toHaveAttribute('dir', 'rtl')
    expect(sheet.textContent).toMatch(/نصائح لأولياء الأمور/)
  })
  it('says so when a lesson has no sheet', () => {
    page('py-loops')
    expect(screen.getByRole('alert').textContent).toMatch(/no tip sheet/)
    expect(hasTipSheet('py-loops')).toBe(false)
    expect(hasTipSheet('cs-05-kindness-online-and-cyberbullying')).toBe(true)
  })
  it('print hides the buttons: they carry the no-print class, and the stylesheet has a print block', async () => {
    const { container } = page('cs-02-spot-the-phishing')
    expect(container.querySelector('.tips-actions')).toHaveClass('no-print')
    const css = (await import('node:fs')).readFileSync('src/pages/parent-tips.css', 'utf8')
    expect(css).toMatch(/@media print/)
    expect(css).toMatch(/\.no-print[^}]*display: none/)
    expect(css).toMatch(/@page \{ size: A4/)
  })
})

describe('the safe text renderer', () => {
  it('turns lesson text into elements, never into HTML, links or scripts', () => {
    const { container } = render(<RichText text={'# Title\n\nA **bold** and *slanted* and `code` word.\n\n- one\n- <script>alert(1)</script>\n\n1. first\n2. second\n\n[a link](https://x.example) <img src=x onerror=alert(1)>'} />)
    expect(container.querySelector('h1').textContent).toBe('Title')
    expect(container.querySelector('strong').textContent).toBe('bold')
    expect(container.querySelector('em').textContent).toBe('slanted')
    expect(container.querySelector('code').textContent).toBe('code')
    expect(container.querySelectorAll('ul li')).toHaveLength(2)
    expect(container.querySelectorAll('ol li')).toHaveLength(2)
    expect(container.querySelector('script, img, a, iframe')).toBeNull()
    expect(container.textContent).toContain('<script>alert(1)</script>') // shown as text
    expect(container.textContent).toContain('[a link](https://x.example)') // not turned into a link
  })
})
