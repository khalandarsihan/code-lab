import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import CourseCatalogue from '../../src/home/CourseCatalogue.jsx'

const course = (slug, title, category, gradeBand, extra = {}) => ({
  slug, title, description: `About ${title}`, category, gradeBand, icon: 'code', accentColor: 'blue', lessonCount: 3, estimatedHours: 2,
  status: 'not_started', percent: 0, completedTasks: 0, taskCount: 9, ...extra,
})
const courses = [
  course('rb', 'Robot Grid World', 'Robotics', 'Grades 4-7'),
  course('cb', 'Computer Basics', 'Computer Basics', 'Grades 4-6'),
  course('mid', 'Circuits', 'Robotics', 'Grades 5-9'),
  course('py', 'Python Basics', 'Python', 'Grades 6-8', { status: 'in_progress', percent: 40, completedTasks: 4 }),
  course('sql', 'SQL Fundamentals', 'Databases', 'Grades 9-12'),
]

const Where = () => <p data-testid="where">{useLocation().search}</p>
const show = (url = '/courses', user = 'kid@school.test') =>
  render(<MemoryRouter initialEntries={[url]}><CourseCatalogue courses={courses} user={user} /><Where /></MemoryRouter>)
const titles = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent.replace(/\s*\(.*\)$/, ''))
const pick = (grade) => userEvent.selectOptions(screen.getByLabelText('Grade'), grade)

afterEach(() => localStorage.clear())

describe('course catalogue grade filter', () => {
  it('shows every course with All grades, sorted by first grade, in one grid with no band headings', () => {
    show()
    expect(screen.getByLabelText('Grade')).toHaveValue('')
    expect(titles()).toEqual(['Computer Basics', 'Robot Grid World', 'Circuits', 'Python Basics', 'SQL Fundamentals'])
    expect(screen.getByRole('status')).toHaveTextContent('5 courses')
    expect(screen.queryByText(/^Grades 4-6$/, { selector: 'h3' })).toBeNull()
  })

  it('a 5-9 course appears for grades 5 to 9 and not for 4 or 10', async () => {
    show()
    for (const [grade, visible] of [[4, false], [5, true], [7, true], [9, true], [10, false]]) {
      await pick(String(grade))
      expect(!!screen.queryByText('Circuits'), `grade ${grade}`).toBe(visible)
    }
  })

  it('with a grade picked, sorts by category group then title and puts started courses in an In progress section', async () => {
    show()
    await pick('6')
    expect(screen.getByRole('heading', { name: 'In progress' })).toBeTruthy()
    expect(titles()).toEqual(['In progress', 'Python Basics', 'Computer Basics', 'Circuits', 'Robot Grid World'])
  })

  it('keeps the grade in the URL and remembers it per user; the URL wins over what is remembered', async () => {
    const first = show()
    await pick('8')
    expect(screen.getByTestId('where')).toHaveTextContent('?grade=8')
    expect(localStorage.getItem('codelab.courseGrade.v1:kid@school.test')).toBe('8')
    first.unmount()

    const second = show('/courses') // no URL grade: the remembered one
    expect(screen.getByLabelText('Grade')).toHaveValue('8')
    second.unmount()

    show('/courses?grade=11') // URL beats storage
    expect(screen.getByLabelText('Grade')).toHaveValue('11')
    expect(titles()).toEqual(['SQL Fundamentals'])
    await pick('')
    expect(screen.getByTestId('where')).toHaveTextContent(/^$/)
    expect(localStorage.getItem('codelab.courseGrade.v1:kid@school.test')).toBeNull()
  })

  it('ignores a grade in the URL that is not on offer', () => {
    show('/courses?grade=99')
    expect(screen.getByLabelText('Grade')).toHaveValue('')
    expect(titles()).toHaveLength(5)
  })

  it('combines grade, category chip and search; Clear filters resets all three', async () => {
    show('/courses?grade=6')
    await userEvent.click(screen.getByRole('button', { name: /^Robotics/ }))
    expect(titles().filter((x) => x !== 'In progress')).toEqual(['Circuits', 'Robot Grid World'])
    await userEvent.type(screen.getByRole('searchbox'), 'circuit')
    expect(titles()).toEqual(['Circuits'])
    expect(screen.getByRole('status')).toHaveTextContent('1 course')
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByLabelText('Grade')).toHaveValue('')
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.getByRole('status')).toHaveTextContent('5 courses')
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
  })

  it('shows a friendly empty state when nothing matches, with a way out', async () => {
    show('/courses?grade=4')
    await userEvent.click(screen.getByRole('button', { name: /^Databases/ }))
    expect(screen.getByRole('status')).toHaveTextContent('0 courses')
    const empty = screen.getByRole('heading', { name: 'No courses match' }).parentElement
    expect(within(empty).getByRole('button', { name: 'Clear filters' })).toBeTruthy()
    await userEvent.click(within(empty).getByRole('button', { name: 'Clear filters' }))
    expect(titles()).toHaveLength(5)
  })
})
