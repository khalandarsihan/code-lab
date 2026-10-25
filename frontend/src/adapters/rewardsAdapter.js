// Stars, points, level and badges (see rewards/rules.js and codelab/rewards.py). `@backend` is chosen at build time (see lessonAdapter.js).
//   getRewards() -> Promise<{ enabled, soundAllowed, tasks, stars, points, level: { level, points, from, to, percent },
//                             badges: [{ badge, ref, awardedOn }] }>
//   With rewards switched off for the student's class (Frappe only): { enabled: false, soundAllowed }.
export * from '@backend/rewards.js'
