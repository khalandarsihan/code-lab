// How each badge looks: an icon and a course accent colour (the accent names are the design system's, see ui/tokens.css).
import { Award, Bot, Cpu, Crown, Flame, Footprints, GraduationCap, Medal, Rocket, Route, Sprout, Star, Swords, Target, Trophy } from 'lucide-react'

export const BADGE_LOOK = {
  'first-task': { icon: Sprout, accent: 'green' },
  'ten-tasks': { icon: Footprints, accent: 'teal' },
  'fifty-tasks': { icon: Rocket, accent: 'blue' },
  'first-lesson': { icon: GraduationCap, accent: 'indigo' },
  course: { icon: Trophy, accent: 'purple' },
  'three-stars': { icon: Star, accent: 'amber' },
  'stars-25': { icon: Medal, accent: 'orange' },
  'stars-100': { icon: Crown, accent: 'amber' },
  independent: { icon: Target, accent: 'pink' },
  'streak-3': { icon: Flame, accent: 'orange' },
  'streak-7': { icon: Flame, accent: 'pink' },
  'robot-driver': { icon: Route, accent: 'teal' },
  'robot-gold': { icon: Award, accent: 'amber' },
  'sumo-victor': { icon: Swords, accent: 'purple' },
  'circuit-builder': { icon: Cpu, accent: 'blue' },
}
export const FALLBACK_LOOK = { icon: Bot, accent: 'indigo' }
