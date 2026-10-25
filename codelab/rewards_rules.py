"""Stars, points, levels and badges: the rules only, with no database. The same rules are in frontend/src/rewards/rules.js and
both are tested on the same cases (codelab/tests/rewards_cases.json).

* **Stars for a task** (1 to 3): 1 for passing, 2 for passing without a hint or the solution, 3 for passing on the first try
  without a hint or the solution. A challenge task earns the stars of its Bronze / Silver / Gold tier instead (see challenges.py).
* **Points**: 10 for every task passed and 5 for every star. Badges give no points.
* **Level**: ten levels, from the points. The last level has no "next".
* **Badges**: earned once, never taken away.
"""

POINTS_PER_TASK = 10
POINTS_PER_STAR = 5
LEVEL_STARTS = (0, 50, 125, 225, 350, 500, 700, 950, 1250, 1600)

# the one-off badges in the order they are shown; "course" is earned once for every finished course (its ref is the course)
BADGE_IDS = (
	"first-task",
	"ten-tasks",
	"fifty-tasks",
	"first-lesson",
	"course",
	"three-stars",
	"stars-25",
	"stars-100",
	"independent",
	"streak-3",
	"streak-7",
	"robot-driver",
	"robot-gold",
	"sumo-victor",
	"circuit-builder",
)


def task_stars(first_try: bool, hints_used: int, solution_viewed: bool) -> int:
	"""Stars for a passed task that is not a challenge."""
	if solution_viewed or hints_used > 0:
		return 1
	return 3 if first_try else 2


def points_for(tasks_passed: int, total_stars: int) -> int:
	return max(0, tasks_passed) * POINTS_PER_TASK + max(0, total_stars) * POINTS_PER_STAR


def level_for(points: int) -> dict:
	"""{"level": 1..10, "points", "from", "to" (None at the top), "percent" (how far to the next level, 0..100)}."""
	points = max(0, int(points))
	level = 1
	for i, start in enumerate(LEVEL_STARTS, start=1):
		if points >= start:
			level = i
	start = LEVEL_STARTS[level - 1]
	end = LEVEL_STARTS[level] if level < len(LEVEL_STARTS) else None
	percent = 100 if end is None else min(99, (points - start) * 100 // (end - start))
	return {"level": level, "points": points, "from": start, "to": end, "percent": percent}


def badges_earned(facts: dict) -> list[list]:
	"""[[badge id, ref or None], ...] earned by these facts, in display order.

	facts: completed_tasks, completed_lessons, completed_courses (list of course slugs), total_stars, three_star_tasks,
	two_plus_star_tasks, robot_passed, challenge_gold, sumo_passed, circuit_passed, streak_days.
	"""
	f = facts
	tasks, stars = f.get("completed_tasks", 0), f.get("total_stars", 0)
	checks = {
		"first-task": tasks >= 1,
		"ten-tasks": tasks >= 10,
		"fifty-tasks": tasks >= 50,
		"first-lesson": f.get("completed_lessons", 0) >= 1,
		"three-stars": f.get("three_star_tasks", 0) >= 1,
		"stars-25": stars >= 25,
		"stars-100": stars >= 100,
		"independent": f.get("two_plus_star_tasks", 0) >= 10,
		"streak-3": f.get("streak_days", 0) >= 3,
		"streak-7": f.get("streak_days", 0) >= 7,
		"robot-driver": bool(f.get("robot_passed")),
		"robot-gold": bool(f.get("challenge_gold")),
		"sumo-victor": bool(f.get("sumo_passed")),
		"circuit-builder": bool(f.get("circuit_passed")),
	}
	out = []
	for badge in BADGE_IDS:
		if badge == "course":
			out.extend([["course", slug] for slug in sorted(f.get("completed_courses") or [])])
		elif checks[badge]:
			out.append([badge, None])
	return out
