"""Progress arithmetic for the home pages. Plain Python (no database), so it is easy to test.

`api.py` reads the rows from the database and hands them to these functions.
"""

from datetime import date, timedelta

NOT_STARTED = "Not started"
IN_PROGRESS = "In progress"
COMPLETED = "Completed"


def percent(done: int, total: int) -> int:
	"""Whole-number percentage, 0 when there is nothing to do. Never above 100."""
	if not total:
		return 0
	return min(100, round(100 * done / total))


def lesson_status(total: int, done: int, attempted: bool) -> str:
	if total and done >= total:
		return COMPLETED
	if done > 0 or attempted:
		return IN_PROGRESS
	return NOT_STARTED


def lesson_rows(lessons, task_counts, completed, attempted, last_attempt) -> list[dict]:
	"""One row per lesson of a course, in course order, with this student's status.

	lessons       iterable of dicts with name, title, grade, runtime, sequence, sequence_in_course
	task_counts   {lesson: number of tasks}
	completed     {lesson: tasks this student completed}
	attempted     set of lessons this student has attempted
	last_attempt  {lesson: datetime of the last attempt}
	"""
	rows = []
	ordered = sorted(lessons, key=lambda x: (x.get("sequence_in_course") or 0, x.get("sequence") or 0, x["name"]))
	for lesson in ordered:
		name = lesson["name"]
		total = task_counts.get(name, 0)
		# Progress rows of tasks that were removed from the lesson later must not push it past 100%.
		done = min(int(completed.get(name, 0)), total)
		rows.append(
			{
				"id": name,
				"title": lesson["title"],
				"grade": lesson.get("grade"),
				"runtime": lesson.get("runtime"),
				"sequence": lesson.get("sequence_in_course") or 0,
				"task_count": total,
				"completed_tasks": done,
				"percent": percent(done, total),
				"status": lesson_status(total, done, name in attempted),
				"last_attempt_on": last_attempt.get(name),
			}
		)
	return rows


def course_totals(rows: list[dict]) -> dict:
	tasks = sum(r["task_count"] for r in rows)
	done = sum(r["completed_tasks"] for r in rows)
	lessons_done = sum(1 for r in rows if r["status"] == COMPLETED)
	if rows and lessons_done == len(rows):
		status = COMPLETED
	elif any(r["status"] != NOT_STARTED for r in rows):
		status = IN_PROGRESS
	else:
		status = NOT_STARTED
	return {
		"lesson_count": len(rows),
		"completed_lessons": lessons_done,
		"task_count": tasks,
		"completed_tasks": done,
		"percent": percent(done, tasks),
		"status": status,
	}


def next_lesson_id(rows: list[dict]) -> str | None:
	"""Where to continue: the unfinished lesson attempted most recently, else the first unfinished one."""
	unfinished = [r for r in rows if r["status"] != COMPLETED]
	touched = [r for r in unfinished if r["last_attempt_on"]]
	if touched:
		return max(touched, key=lambda r: r["last_attempt_on"])["id"]
	return unfinished[0]["id"] if unfinished else None


def current_streak(active_days: set[date], today: date) -> int:
	"""Days in a row with at least one attempt, counting back from today.

	A day without an attempt yet today does not break the streak: it counts back from yesterday.
	"""
	day = today if today in active_days else today - timedelta(days=1)
	streak = 0
	while day in active_days:
		streak += 1
		day -= timedelta(days=1)
	return streak


def weekly_activity(counts: dict[date, int], today: date, days: int = 7) -> list[dict]:
	"""Attempts per day for the last `days` days, oldest first, today last."""
	out = []
	for back in range(days - 1, -1, -1):
		day = today - timedelta(days=back)
		out.append({"date": day.isoformat(), "attempts": int(counts.get(day, 0))})
	return out


def score_percent(tests_passed: int, tests_total: int) -> int:
	return percent(tests_passed or 0, tests_total or 0)
