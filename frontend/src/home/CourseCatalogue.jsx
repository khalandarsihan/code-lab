import { gridProps } from './gridLayout.js'
import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { GRADES, categoriesOf, filterCourses, parseGrade, sortCourses } from '../courses/catalogue.js'
import Mascot from '../mascot/Mascot.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import Button from '../ui/Button.jsx'
import { groupByPath } from '../courses/paths.js'
import CourseCard from './CourseCard.jsx'
import PathCard from './PathCard.jsx'

const storageKey = (user) => `codelab.courseGrade.v1${user ? `:${user}` : ''}`
const remembered = (user) => {
  try {
    return parseGrade(globalThis.localStorage?.getItem(storageKey(user)))
  } catch {
    return null
  }
}
const remember = (user, grade) => {
  try {
    if (grade) globalThis.localStorage?.setItem(storageKey(user), String(grade))
    else globalThis.localStorage?.removeItem(storageKey(user))
  } catch {
    /* private window or full storage: the choice lasts until the page is closed */
  }
}

const card = (item) => (item.kind === 'path'
  ? <PathCard key={`path-${item.path}`} path={item.path} levels={item.levels} />
  : <CourseCard key={item.course.slug} course={item.course} />)

/**
 * Search box, grade dropdown, category chips and one grid of courses.
 * The grade is kept in the URL (?grade=6, so it can be shared) and, as a convenience, per user in localStorage; the URL wins.
 */
export default function CourseCatalogue({ courses, user }) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const urlGrade = params.get('grade')
  const grade = urlGrade !== null ? parseGrade(urlGrade) : remembered(user)
  const categories = useMemo(() => categoriesOf(courses), [courses])
  const shown = useMemo(() => sortCourses(filterCourses(courses, { category, query, grade }), grade), [courses, category, query, grade])
  // Courses that are levels of one path (Python Beginner, Intermediate, Advanced) share one card; a path shows the levels that match the filters.
  const items = useMemo(() => groupByPath(shown, courses), [shown, courses])
  const isStarted = (item) => (item.kind === 'path' ? item.levels : [item.course]).some((c) => c.status === 'in_progress')
  // With a grade picked, the courses the student has started come first, in a small section of their own.
  const started = grade ? items.filter(isStarted) : []
  const rest = started.length ? items.filter((item) => !isStarted(item)) : items
  const filtering = Boolean(query.trim() || category || grade)

  const setGrade = (value) => {
    const next = parseGrade(value)
    remember(user, next)
    setParams((old) => {
      const p = new URLSearchParams(old)
      if (next) p.set('grade', String(next))
      else p.delete('grade')
      return p
    }, { replace: true })
  }
  const clear = () => {
    setQuery('')
    setCategory('')
    setGrade('')
  }

  return (
    <div className="catalogue">
      <div className="catalogue-tools">
        <div className="search-box">
          <Search size={18} aria-hidden="true" />
          <label htmlFor="course-search" className="ds-sr-only">{t('courses.search')}</label>
          <input id="course-search" type="search" placeholder={t('courses.search')} value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
        </div>
        <div className="grade-select">
          <label htmlFor="course-grade">{t('courses.grade')}</label>
          <select id="course-grade" value={grade ?? ''} onChange={(e) => setGrade(e.target.value)}>
            <option value="">{t('courses.allGrades')}</option>
            {GRADES.map((g) => <option key={g} value={g}>{t('courses.gradeN', { grade: g })}</option>)}
          </select>
        </div>
        {categories.length > 1 && (
          <div className="chips" role="group" aria-label={t('courses.filterBy')}>
            <button type="button" className="chip" aria-pressed={!category} onClick={() => setCategory('')}>{t('courses.all')}</button>
            {categories.map((c) => (
              <button key={c.name} type="button" className="chip" aria-pressed={category === c.name} onClick={() => setCategory(category === c.name ? '' : c.name)}>
                {c.name} <span className="chip-count">{c.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="catalogue-status">
        <p className="catalogue-count" role="status">{t('courses.count', { count: items.length })}</p>
        {filtering && shown.length > 0 && <Button variant="ghost" onClick={clear}>{t('courses.clearFilters')}</Button>}
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={<Mascot mood="sleepy" size={96} />}
          title={t('courses.noMatchTitle')}
          action={filtering && <Button onClick={clear}>{t('courses.clearFilters')}</Button>}
        >
          {t('courses.noMatch')}
        </EmptyState>
      ) : (
        <>
          {started.length > 0 && (
            <section aria-labelledby="catalogue-started">
              <h3 id="catalogue-started" className="catalogue-band">{t('courses.inProgress')}</h3>
              <div className="course-grid balanced" {...gridProps(started.length)}>{started.map(card)}</div>
            </section>
          )}
          {rest.length > 0 && <div className="course-grid balanced" {...gridProps(rest.length)}>{rest.map(card)}</div>}
        </>
      )}
    </div>
  )
}
