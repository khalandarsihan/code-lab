import { SearchX, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { bandLabel, categoriesOf, filterCourses, groupByGradeBand } from '../courses/catalogue.js'
import EmptyState from '../ui/EmptyState.jsx'
import Button from '../ui/Button.jsx'
import CourseCard from './CourseCard.jsx'

/** Search box, category chips, and the courses grouped by grade band. */
export default function CourseCatalogue({ courses }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const categories = useMemo(() => categoriesOf(courses), [courses])
  const groups = useMemo(() => groupByGradeBand(filterCourses(courses, { category, query })), [courses, category, query])
  const filtering = Boolean(query.trim() || category)

  return (
    <div className="catalogue">
      <div className="catalogue-tools">
        <div className="search-box">
          <Search size={18} aria-hidden="true" />
          <label htmlFor="course-search" className="ds-sr-only">Search courses</label>
          <input id="course-search" type="search" placeholder="Search courses" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
        </div>
        {categories.length > 1 && (
          <div className="chips" role="group" aria-label="Filter by category">
            <button type="button" className="chip" aria-pressed={!category} onClick={() => setCategory('')}>All</button>
            {categories.map((c) => (
              <button key={c.name} type="button" className="chip" aria-pressed={category === c.name} onClick={() => setCategory(category === c.name ? '' : c.name)}>
                {c.name} <span className="chip-count">{c.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <p className="ds-sr-only" role="status">{groups.reduce((n, g) => n + g.courses.length, 0)} courses shown</p>

      {groups.length === 0 ? (
        <EmptyState
          icon={<SearchX size={28} />}
          title="No courses match"
          action={filtering && <Button onClick={() => (setQuery(''), setCategory(''))}>Clear search and filters</Button>}
        >
          Try a different word, or show every category.
        </EmptyState>
      ) : (
        groups.map((g) => (
          <section key={g.band} aria-label={g.label} className="catalogue-group">
            <h3 className="catalogue-band">{bandLabel(g.band)}</h3>
            <div className="course-grid">
              {g.courses.map((c) => <CourseCard key={c.slug} course={c} />)}
            </div>
          </section>
        ))
      )}
    </div>
  )
}
