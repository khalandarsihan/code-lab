import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import Button from '../ui/Button.jsx'
import { levelRank } from './paths.js'
import { levelName, pathTitle } from './pathText.js'

/**
 * On a course page: the levels of the course's learning path, "Previous level" and "Next level", and the recommended course to do first.
 * Advice only: every link is open. Renders nothing for a course that is not on a path (or is its only level).
 */
export default function PathNav({ course }) {
  const { t } = useTranslation()
  const levels = [...(course.pathLevels ?? [])].sort((a, b) => levelRank(a.level) - levelRank(b.level))
  if (!course.path || levels.length < 2) return null
  const i = levels.findIndex((l) => l.slug === course.slug)
  const previous = levels[i - 1]
  const next = levels[i + 1]
  const prerequisite = levels.find((l) => l.slug === course.recommendedPrerequisite)
  return (
    <nav className="path-nav" aria-label={t('paths.navLabel', { path: pathTitle(course.path, t) })} data-path={course.path}>
      <ol className="path-nav-steps">
        {levels.map((l) => (
          <li key={l.slug}>
            {l.slug === course.slug
              ? <span aria-current="step">{levelName(l.level, t)} <span className="ds-sr-only">({t('paths.youAreHere')})</span></span>
              : <Link to={`/course/${l.slug}`}>{levelName(l.level, t)}</Link>}
          </li>
        ))}
      </ol>
      <div className="path-nav-links">
        {previous && <Button as={Link} to={`/course/${previous.slug}`} iconStart={<ArrowLeft size={16} className="ds-icon-flip" aria-hidden="true" />}>{t('paths.previousLevel')}: {levelName(previous.level, t)}</Button>}
        {next && <Button as={Link} to={`/course/${next.slug}`} iconEnd={<ArrowRight size={16} className="ds-icon-flip" aria-hidden="true" />}>{t('paths.nextLevel')}: {levelName(next.level, t)}</Button>}
      </div>
      <p className="muted path-nav-note">
        {prerequisite ? t('paths.recommendedFirst', { course: prerequisite.title }) + ' ' : ''}{t('paths.advice')}
      </p>
    </nav>
  )
}
