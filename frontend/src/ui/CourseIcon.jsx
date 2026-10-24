import { BookOpen, Box, Braces, Code, Cpu, Database, GitBranch, Globe, LayoutTemplate, Palette, Puzzle, Rocket, Server, Terminal } from 'lucide-react'

// The fixed icon set a Lab Course can choose from (codelab/constants.py COURSE_ICONS).
const ICONS = {
  code: Code, terminal: Terminal, globe: Globe, database: Database, 'git-branch': GitBranch, server: Server, box: Box,
  cpu: Cpu, 'book-open': BookOpen, rocket: Rocket, puzzle: Puzzle, layout: LayoutTemplate, palette: Palette, braces: Braces,
}
export const COURSE_ICON_NAMES = Object.keys(ICONS)

/** A course's icon on a tile in its accent colour: <CourseIcon name="database" accent="teal" /> */
export default function CourseIcon({ name, accent, size = 24, tile = 48 }) {
  const Icon = ICONS[name] ?? BookOpen
  return (
    <span className="ds-course-icon" data-accent={accent} style={{ inlineSize: tile, blockSize: tile }}>
      <Icon size={size} aria-hidden="true" />
    </span>
  )
}
