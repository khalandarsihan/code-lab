// Stars, points, levels and badges: the rules only. Python twin: codelab/rewards_rules.py (both are tested on the same cases,
// codelab/tests/rewards_cases.json). See the README, "Rewards".

export const POINTS_PER_TASK = 10
export const POINTS_PER_STAR = 5
export const LEVEL_STARTS = [0, 50, 125, 225, 350, 500, 700, 950, 1250, 1600]

// the one-off badges in the order they are shown; "course" is earned once for every finished course (its ref is the course)
export const BADGE_IDS = [
  'first-task', 'ten-tasks', 'fifty-tasks', 'first-lesson', 'course', 'three-stars', 'stars-25', 'stars-100',
  'independent', 'streak-3', 'streak-7', 'robot-driver', 'robot-gold', 'sumo-victor', 'circuit-builder',
]

/** Stars for a passed task that is not a challenge: 1 for passing, 2 without a hint or the solution, 3 on the first try as well. */
export function taskStars(firstTry, hintsUsed, solutionViewed) {
  if (solutionViewed || hintsUsed > 0) return 1
  return firstTry ? 3 : 2
}

export const pointsFor = (tasksPassed, totalStars) =>
  Math.max(0, tasksPassed) * POINTS_PER_TASK + Math.max(0, totalStars) * POINTS_PER_STAR

/** { level: 1..10, points, from, to (null at the top), percent (how far to the next level, 0..100) } */
export function levelFor(points) {
  const p = Math.max(0, Math.floor(points))
  let level = 1
  LEVEL_STARTS.forEach((start, i) => {
    if (p >= start) level = i + 1
  })
  const from = LEVEL_STARTS[level - 1]
  const to = level < LEVEL_STARTS.length ? LEVEL_STARTS[level] : null
  const percent = to === null ? 100 : Math.min(99, Math.floor(((p - from) * 100) / (to - from)))
  return { level, points: p, from, to, percent }
}

/** [[badge id, ref or null], ...] earned by these facts (snake_case keys, as the server sends them), in display order. */
export function badgesEarned(f) {
  const tasks = f.completed_tasks ?? 0
  const stars = f.total_stars ?? 0
  const checks = {
    'first-task': tasks >= 1,
    'ten-tasks': tasks >= 10,
    'fifty-tasks': tasks >= 50,
    'first-lesson': (f.completed_lessons ?? 0) >= 1,
    'three-stars': (f.three_star_tasks ?? 0) >= 1,
    'stars-25': stars >= 25,
    'stars-100': stars >= 100,
    independent: (f.two_plus_star_tasks ?? 0) >= 10,
    'streak-3': (f.streak_days ?? 0) >= 3,
    'streak-7': (f.streak_days ?? 0) >= 7,
    'robot-driver': Boolean(f.robot_passed),
    'robot-gold': Boolean(f.challenge_gold),
    'sumo-victor': Boolean(f.sumo_passed),
    'circuit-builder': Boolean(f.circuit_passed),
  }
  const out = []
  for (const id of BADGE_IDS) {
    if (id === 'course') for (const slug of [...(f.completed_courses ?? [])].sort()) out.push(['course', slug])
    else if (checks[id]) out.push([id, null])
  }
  return out
}

/** What changed between two rewards snapshots: { stars, badges: [{ badge, ref }], levelUp: new level or null }. */
export function rewardsDelta(before, after) {
  const key = (b) => `${b.badge}|${b.ref ?? ''}`
  const had = new Set((before?.badges ?? []).map(key))
  return {
    stars: Math.max(0, (after?.stars ?? 0) - (before?.stars ?? 0)),
    badges: (after?.badges ?? []).filter((b) => !had.has(key(b))).map(({ badge, ref }) => ({ badge, ref })),
    levelUp: (after?.level?.level ?? 1) > (before?.level?.level ?? 1) ? after.level.level : null,
  }
}
