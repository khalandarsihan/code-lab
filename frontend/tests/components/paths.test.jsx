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

describe('the catalogue groups a learning path into one ordinary card', () => {
  const python = () => grid().find((a) => a.dataset.path === 'python')

  it('shows one Python card that opens the path page, and the other courses as before', () => {
    show()
    expect(grid()).toHaveLength(2)
    expect(within(python()).getByRole('link', { name: /^Python/ })).toHaveAttribute('href', '/path/python')
    expect(within(python()).queryByRole('list')).toBeNull() // no level boxes inside the card
    expect(within(python()).getByText('Grades 6-12')).toBeTruthy()
    expect(within(python()).getByText('3 levels')).toBeTruthy()
    expect(screen.getByRole('status')).toHaveTextContent('2 courses') // a path is one entry, like a course
  })

  it('says Continue with the level in progress', () => {
    show()
    expect(within(python()).getByText('Continue Intermediate', { exact: false })).toBeTruthy()
  })

  it('the grade dropdown still works: the card follows the levels that match, and goes when none does', async () => {
    show()
    await pick('9')
    expect(within(python()).getByText('Grades 8-10')).toBeTruthy()
    expect(within(python()).getByText('1 level')).toBeTruthy()
    await pick('8')
    expect(within(python()).getByText('Grades 6-10')).toBeTruthy()
    await pick('5')
    expect(python()).toBeUndefined()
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
