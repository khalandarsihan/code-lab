// Stars, points, level and badges in the local demo: worked out in the browser from the saved progress with the same rules as the server.
import { currentStreak, localDay } from '../../courses/courseProgress.js'
import { badgesEarned, levelFor, pointsFor, taskStars } from '../../rewards/rules.js'
import { readAll } from '../draftStore.js'
import { taskKinds } from './lessons.js'
import { readActivity, STARS_KEY } from './progress.js'

const ROBOT = new Set(['robot_grid', 'robot_nav'])

export async function getRewards() {
  const progress = readAll('codelab.progress.v1')
  const challengeStars = readAll(STARS_KEY)
  const kinds = taskKinds()
  const activity = readActivity()

  // "first try": the first check ever made on the task passed
  const seen = new Set()
  const firstTry = new Set()
  for (const a of activity) {
    const key = `${a.lesson}/${a.task}`
    if (seen.has(key)) continue
    seen.add(key)
    if (a.passed) firstTry.add(key)
  }

  let tasks = 0
  let stars = 0
  let threeStar = 0
  let twoPlus = 0
  let robot = false
  let gold = false
  let sumo = false
  let circuit = false
  for (const [lessonId, lesson] of Object.entries(progress)) {
    for (const [taskId, t] of Object.entries(lesson.tasks ?? {})) {
      const kind = kinds[lessonId]?.tasks[taskId]
      if (t.status !== 'passed' || !kind) continue
      const key = `${lessonId}/${taskId}`
      const s = kind.challenge
        ? Math.max(1, challengeStars[key] ?? 1)
        : taskStars(firstTry.has(key), t.hintsUsed ?? 0, Boolean(t.solutionViewed))
      tasks += 1
      stars += s
      if (s >= 3) threeStar += 1
      if (s >= 2) twoPlus += 1
      if (ROBOT.has(kind.type)) robot = true
      if (kind.type === 'robot_sumo') sumo = true
      if (kind.type === 'circuit') circuit = true
      if (kind.challenge && s >= 3) gold = true
    }
  }

  const lessons = Object.entries(kinds)
  const done = new Set(lessons.filter(([id]) => progress[id]?.status === 'completed').map(([id]) => id))
  const byCourse = {}
  for (const [id, l] of lessons) if (l.course) (byCourse[l.course] ??= []).push(id)
  const completedCourses = Object.entries(byCourse).filter(([, ids]) => ids.every((id) => done.has(id))).map(([slug]) => slug)

  const days = new Set(activity.map((a) => localDay(new Date(a.t))))
  const facts = {
    completed_tasks: tasks, completed_lessons: done.size, completed_courses: completedCourses, total_stars: stars,
    three_star_tasks: threeStar, two_plus_star_tasks: twoPlus, robot_passed: robot, challenge_gold: gold, sumo_passed: sumo,
    circuit_passed: circuit, streak_days: currentStreak(days, new Date()),
  }
  const points = pointsFor(tasks, stars)
  return {
    enabled: true,
    soundAllowed: true,
    tasks,
    stars,
    points,
    level: levelFor(points),
    badges: badgesEarned(facts).map(([badge, ref]) => ({ badge, ref, awardedOn: null })),
  }
}
