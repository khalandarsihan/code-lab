import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import CourseCatalogue from '../../src/home/CourseCatalogue.jsx'
import PathNav from '../../src/courses/PathNav.jsx'

const course = (slug, title, category, gradeBand, extra = {}) => ({
  slug, title, description: `About ${title}`, category, gradeBand, icon: 'code', accentColor: 'blue', lessonCount: 3, estimatedHours: 2,
  status: 'not_started', percent: 0, completedTasks: 0, taskCount: 9, ...extra,
})
const courses = [
  course('python-basics', 'Python Basics', 'Python', 'Grades 6-8', { path: 'python', level: 'beginner', status: 'completed', percent: 100 }),
  course('python-intermediate', 'Python Intermediate', 'Python', 'Grades 8-10', { path: 'python', level: 'intermediate', recommendedPrerequisite: 'python-basics', status: 'in_progress', percent: 30 }),
  course('python-advanced', 'Python Advanced', 'Python', 'Grades 10-12', { path: 'python', level: 'advanced', recommendedPrerequisite: 'python-intermediate' }),
  course('sql', 'SQL Fundamentals', 'Databases', 'Grades 9-12'),
]
const show = (url = '/courses') => render(<MemoryRouter initialEntries={[url]}><CourseCatalogue courses={courses} user="kid@school.test" /></MemoryRouter>)
const grid = () => screen.queryAllByRole('article')
const pick = (g) => userEvent.selectOptions(screen.getByLabelText('Grade'), g)

afterEach(() => localStorage.clear())

describe('the catalogue groups a learning path into one card', () => {
  it('shows one Python card with a link to each level, and the other courses as before', () => {
    show()
    expect(grid()).toHaveLength(2)
    const path = grid().find((a) => a.dataset.path === 'python')
    const levels = within(path).getByRole('list', { name: 'Levels' })
    expect(within(levels).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/course/python-basics', '/course/python-intermediate', '/course/python-advanced'])
    expect(screen.getByRole('status')).toHaveTextContent('2 courses') // a path is one entry, like a course
  })

  it('the card opens the level in progress', () => {
    show()
    const path = grid().find((a) => a.dataset.path === 'python')
    expect(within(path).getAllByRole('link')[0]).toHaveAttribute('href', '/course/python-intermediate')
  })

  it('the grade dropdown still works: grade 9 keeps Intermediate only, grade 8 keeps two levels, grade 5 hides the path', async () => {
    show()
    const levelNames = () => within(grid().find((a) => a.dataset.path === 'python')).getByRole('list', { name: 'Levels' }).querySelectorAll('li').length
    await pick('9')
    expect(levelNames()).toBe(1)
    await pick('8')
    expect(levelNames()).toBe(2)
    await pick('5')
    expect(grid().find((a) => a.dataset.path === 'python')).toBeUndefined()
  })

  it('level links are plain links: nothing is locked', () => {
    show()
    for (const a of within(grid().find((x) => x.dataset.path === 'python')).getAllByRole('link')) expect(a).not.toHaveAttribute('aria-disabled')
  })
})

describe('the course page path strip', () => {
  const levels = courses.slice(0, 3).map(({ slug, title, gradeBand, level }) => ({ slug, title, gradeBand, level }))
  const nav = (slug) => render(<MemoryRouter><PathNav course={{ ...courses.find((c) => c.slug === slug), pathLevels: levels }} /></MemoryRouter>)

  it('the middle level links to the previous and the next level and names the recommended course', () => {
    nav('python-intermediate')
    expect(screen.getByRole('link', { name: /Previous level: Beginner/ })).toHaveAttribute('href', '/course/python-basics')
    expect(screen.getByRole('link', { name: /Next level: Advanced/ })).toHaveAttribute('href', '/course/python-advanced')
    expect(screen.getByText(/Recommended first: Python Basics/)).toBeTruthy()
    expect(screen.getByText(/Levels are a suggestion/)).toBeTruthy()
  })

  it('the first level has no previous link and the last has no next link', () => {
    const first = nav('python-basics')
    expect(screen.queryByRole('link', { name: /Previous level/ })).toBeNull()
    expect(screen.getByRole('link', { name: /Next level/ })).toBeTruthy()
    first.unmount()
    nav('python-advanced')
    expect(screen.queryByRole('link', { name: /Next level/ })).toBeNull()
  })

  it('renders nothing for a course that is not on a path', () => {
    const { container } = render(<MemoryRouter><PathNav course={{ slug: 'sql', pathLevels: [] }} /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })
})
