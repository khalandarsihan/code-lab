"""The class heatmap: one cell per student and task, worked out from rows the API reads in a few queries.

Plain Python (no database) so the rules are easy to test.

Cell states
  not_started     no attempt at all
  attempted       tried, not passed yet, not stuck
  passed_first    passed on the first attempt
  passed_later    passed after two or more attempts
  stuck           not passed, and either `stuck_attempts` or more attempts, or (when `stuck_time_multiple` is on)
                  more time spent than that multiple of the class's median time on this task
"""

from statistics import median

NOT_STARTED = "not_started"
ATTEMPTED = "attempted"
PASSED_FIRST = "passed_first"
PASSED_LATER = "passed_later"
STUCK = "stuck"
STATES = (NOT_STARTED, ATTEMPTED, PASSED_FIRST, PASSED_LATER, STUCK)

DEFAULT_STUCK_ATTEMPTS = 5
DEFAULT_STUCK_TIME_MULTIPLE = 3.0
MIN_TIME_SAMPLES = 3  # the class median needs a few students to mean anything
MIN_STUCK_SECONDS = 120  # never call it stuck for being 3x slower than a 20 second median


def clean_thresholds(stuck_attempts=None, stuck_time_multiple=None) -> dict:
	"""Validated thresholds. Raises ValueError with a readable message. stuck_time_multiple 0 turns the time rule off."""
	attempts = DEFAULT_STUCK_ATTEMPTS if stuck_attempts in (None, "") else stuck_attempts
	multiple = DEFAULT_STUCK_TIME_MULTIPLE if stuck_time_multiple in (None, "") else stuck_time_multiple
	try:
		attempts = int(attempts)
		multiple = float(multiple)
	except (TypeError, ValueError):
		raise ValueError("The thresholds must be numbers.") from None
	if isinstance(stuck_attempts, bool) or not 2 <= attempts <= 50:
		raise ValueError("Stuck attempts must be a whole number from 2 to 50.")
	if not (multiple == 0 or 1.5 <= multiple <= 20):
		raise ValueError("The time multiple must be 0 (off) or between 1.5 and 20.")
	return {"stuck_attempts": attempts, "stuck_time_multiple": multiple}


def task_medians(rows_by_task: dict) -> dict:
	"""{task key: median seconds spent among students who spent any}, only where there are enough samples."""
	out = {}
	for key, rows in rows_by_task.items():
		times = [r["time_spent_seconds"] for r in rows if r["time_spent_seconds"] > 0]
		if len(times) >= MIN_TIME_SAMPLES:
			out[key] = median(times)
	return out


def classify(row: dict | None, thresholds: dict, class_median: float | None) -> str:
	if not row or not (row["attempts"] or 0):
		return NOT_STARTED
	if row["passed"]:
		return PASSED_FIRST if (row["attempts_to_pass"] or 1) <= 1 else PASSED_LATER
	if row["attempts"] >= thresholds["stuck_attempts"]:
		return STUCK
	multiple = thresholds["stuck_time_multiple"]
	if (
		multiple
		and class_median
		and row["time_spent_seconds"] >= max(MIN_STUCK_SECONDS, multiple * class_median)
	):
		return STUCK
	return ATTEMPTED


def build(students: list[dict], tasks: list[dict], rows: dict, thresholds: dict) -> dict:
	"""
	students  [{user, full_name}]
	tasks     [{lesson, task_id, ...}] in course order
	rows      {(student, lesson, task_id): {attempts, passed, attempts_to_pass, time_spent_seconds, hints_used, solution_viewed}
	Returns {tasks, students: [{..., cells: [[state, attempts, seconds, hints], ...]}], summary}
	"""
	keys = [(t["lesson"], t["task_id"]) for t in tasks]
	by_task = {k: [rows[(s["user"], *k)] for s in students if (s["user"], *k) in rows] for k in keys}
	medians = task_medians(by_task)

	out_students = []
	task_stats = {k: {"attempted": 0, "passed": 0, "stuck": 0, "not_passed_attempted": 0, "attempts": 0} for k in keys}
	for s in students:
		cells = []
		counts = dict.fromkeys(STATES, 0)
		for k in keys:
			row = rows.get((s["user"], *k))
			state = classify(row, thresholds, medians.get(k))
			counts[state] += 1
			cells.append(
				[state, (row or {}).get("attempts") or 0, (row or {}).get("time_spent_seconds") or 0, (row or {}).get("hints_used") or 0]
			)
			st = task_stats[k]
			if state != NOT_STARTED:
				st["attempted"] += 1
				st["attempts"] += cells[-1][1]
			if state in (PASSED_FIRST, PASSED_LATER):
				st["passed"] += 1
			else:
				if state != NOT_STARTED:
					st["not_passed_attempted"] += 1
			if state == STUCK:
				st["stuck"] += 1
		done = counts[PASSED_FIRST] + counts[PASSED_LATER]
		out_students.append(
			{
				"user": s["user"],
				"full_name": s["full_name"],
				"cells": cells,
				"completed": done,
				"completion_percent": round(100 * done / len(keys)) if keys else 0,
				"stuck": counts[STUCK],
			}
		)

	total_cells = len(students) * len(keys)
	passed_cells = sum(s["completed"] for s in out_students)
	# Most missed: the task the most students tried and have not passed; ties go to the one with more attempts.
	missed = sorted(
		(
			(st["not_passed_attempted"], st["attempts"], i)
			for i, k in enumerate(keys)
			for st in [task_stats[k]]
			if st["not_passed_attempted"] > 0
		),
		reverse=True,
	)
	most_missed = None
	if missed:
		i = missed[0][2]
		st = task_stats[keys[i]]
		most_missed = {**tasks[i], "index": i, "students_stuck_or_trying": st["not_passed_attempted"], "stuck": st["stuck"], "attempted": st["attempted"]}
	needing_help = sorted(
		({"user": s["user"], "full_name": s["full_name"], "stuck": s["stuck"]} for s in out_students if s["stuck"]),
		key=lambda s: (-s["stuck"], s["full_name"].lower()),
	)
	return {
		"students": out_students,
		"summary": {
			"class_completion_percent": round(100 * passed_cells / total_cells) if total_cells else 0,
			"most_missed_task": most_missed,
			"students_needing_help": needing_help,
			"student_count": len(students),
			"task_count": len(keys),
		},
	}
