"""Challenges: tasks whose spec has a `challenge` field (a metric, which way is better, and Bronze / Silver / Gold tiers).

What the server does, and what it never does:

* **The marker decides the score.** When a passing answer is saved, the answer is checked again on the marker service, which runs the
  same checker as the browser and returns the measured value and the stars. The browser's own numbers are ignored. If the marker is
  not there nothing is recorded (and nothing is guessed): the attempt is saved as before, without a score.
* **Scores live on the attempts** (`Lab Task Attempt.score` and `.stars`, written once and never edited). The class leaderboard is
  worked out from them every time, so a teacher can reset it, hide it or set a challenge-day window without deleting anything.
* **Privacy.** A student gets numbers only: their own best, the class best, their rank and a percentage, and only when at least three
  people in the class have a score (see `codelab.leaderboard`). Names appear only in the teacher's board.
"""

import frappe
from frappe import _
from frappe.utils import get_datetime, now_datetime

from codelab.assess import clock
from codelab.exceptions import CheckerUnavailable, InvalidAttempt
from codelab.leaderboard import challenge_stat

CHALLENGE_TYPES = ("robot_grid", "robot_nav", "robot_sumo", "ml_classify", "ml_tree")


def challenge_of(spec) -> dict | None:
	"""The `challenge` of a task spec (metric, better, tiers), or None when it has none (or the spec is not what we expect)."""
	if not isinstance(spec, dict):
		return None
	ch = spec.get("challenge")
	if not isinstance(ch, dict) or not isinstance(ch.get("metric"), str) or not isinstance(ch.get("tiers"), dict):
		return None
	return ch


def lower_is_better(challenge: dict) -> bool:
	return (challenge.get("better") or "lower") == "lower"


def verify(task_type: str, spec: dict, answer: dict) -> dict | None:
	"""Check a passing answer again on the marker: {"score": float, "stars": 1..3}, or None when it does not pass, has no challenge,
	or the marker cannot be reached."""
	if task_type not in CHALLENGE_TYPES or challenge_of(spec) is None:
		return None
	from codelab.assess import marking

	try:
		out = marking.check_activity(task_type, spec, answer)
	except (CheckerUnavailable, InvalidAttempt):
		return None
	if not out.get("passed"):
		return None
	c = (out.get("details") or {}).get("challenge") or {}
	value, stars = c.get("value"), c.get("stars")
	if isinstance(value, bool) or not isinstance(value, (int, float)) or not value == value:
		return None
	if isinstance(stars, bool) or not isinstance(stars, int) or not 1 <= stars <= 3:
		return None
	return {"score": round(float(value), 2), "stars": stars, "lower": lower_is_better(challenge_of(spec))}


def is_better(new: float, old, lower: bool) -> bool:
	"""Is `new` a better score than `old` (None or 0 = no score yet)?"""
	if not old:
		return True
	return new < old if lower else new > old


# ---------------------------------------------------------------------------
# settings: hide, a window of time, a reset
# ---------------------------------------------------------------------------
def setting_for(class_name: str, lesson_id: str, task_id: str):
	name = frappe.db.get_value("Lab Challenge Setting", {"lab_class": class_name, "lesson": lesson_id, "task_id": task_id})
	return frappe.get_doc("Lab Challenge Setting", name) if name else None


def counts_from_until(setting):
	"""(start, end): attempts count when made after the later of the window start and the last reset, and up to the window end."""
	if not setting:
		return None, None
	starts = [get_datetime(x) for x in (setting.window_start, setting.reset_on) if x]
	return (max(starts) if starts else None), (get_datetime(setting.window_end) if setting.window_end else None)


def counted_bests(lesson_id: str, task_id: str, students: list[str], setting, lower: bool) -> dict:
	"""{student: {"score": best, "stars": most}} from the passing attempts that count (after any reset, inside any window)."""
	if not students:
		return {}
	start, end = counts_from_until(setting)
	rows = frappe.get_all(
		"Lab Task Attempt",
		filters={"lesson": lesson_id, "task_id": task_id, "student": ["in", list(students)], "passed": 1, "stars": [">", 0]},
		fields=["student", "score", "stars", "attempted_on"],
		limit_page_length=0,
	)
	best: dict = {}
	for r in rows:
		when = get_datetime(r.attempted_on) if r.attempted_on else None
		if (start and (not when or when <= start)) or (end and (not when or when > end)):
			continue
		if not r.score or r.score <= 0:
			continue
		cur = best.get(r.student)
		if cur is None:
			best[r.student] = {"score": r.score, "stars": r.stars}
		else:
			if is_better(r.score, cur["score"], lower):
				cur["score"] = r.score
			cur["stars"] = max(cur["stars"], r.stars)
	return best


def _student_classes(user: str) -> list[str]:
	return sorted(
		row[0]
		for row in frappe.db.sql(
			"select distinct parent from `tabLab Class Student` where parenttype = 'Lab Class' and student = %s", (user,)
		)
	)


def _members(class_name: str) -> list[str]:
	return [row[0] for row in frappe.db.sql(
		"select distinct student from `tabLab Class Student` where parenttype = 'Lab Class' and parent = %s", (class_name,)
	)]


# ---------------------------------------------------------------------------
# what a student is told: numbers only
# ---------------------------------------------------------------------------
def student_stat(user: str, lesson_id: str, task_id: str, spec: dict) -> dict:
	"""How this student's best compares with their class. Never a name or an id; nothing until three people have a score."""
	ch = challenge_of(spec)
	if ch is None:
		return {"available": False}
	lower = lower_is_better(ch)
	out = {"available": True, "metric": ch["metric"], "better": "lower" if lower else "higher"}
	mine_row = frappe.db.get_value(
		"Lab Task Progress", {"student": user, "lesson": lesson_id, "task_id": task_id}, ["best_score", "stars"], as_dict=True
	)
	mine = (mine_row.best_score or None) if mine_row else None
	classes = _student_classes(user)
	if not classes:
		return {**out, "in_class": False, "mine": mine, "shown": False}
	class_name = classes[0]
	setting = setting_for(class_name, lesson_id, task_id)
	if setting and setting.hidden:
		return {**out, "in_class": True, "hidden": True, "shown": False}
	members = _members(class_name)
	bests = counted_bests(lesson_id, task_id, members, setting, lower)
	mine_counted = bests.get(user, {}).get("score")
	others = [v["score"] for s, v in bests.items() if s != user]
	stat = challenge_stat(mine_counted, others, lower)
	if mine_counted is None:
		stat["mine"] = mine  # your best of all time, even if it is outside the window
	result = {**out, "in_class": True, **stat}
	if setting and (setting.window_start or setting.window_end):
		result["window"] = True
	return result


# ---------------------------------------------------------------------------
# what a teacher sees: names, ranks, and the controls
# ---------------------------------------------------------------------------
def teacher_board(class_name: str, lesson_id: str, task_id: str, spec: dict) -> dict:
	ch = challenge_of(spec)
	if ch is None:
		frappe.throw(_("This task is not a challenge."), frappe.DoesNotExistError)
	lower = lower_is_better(ch)
	setting = setting_for(class_name, lesson_id, task_id)
	members = _members(class_name)
	bests = counted_bests(lesson_id, task_id, members, setting, lower)
	people = {
		u.name: u.full_name or u.name
		for u in frappe.get_all("User", filters={"name": ["in", members or [""]]}, fields=["name", "full_name"])
	}
	ranked = sorted(bests.items(), key=lambda kv: (kv[1]["score"] if lower else -kv[1]["score"], people.get(kv[0], kv[0])))
	rows = []
	last, rank = None, 0
	for i, (student, v) in enumerate(ranked, start=1):
		if v["score"] != last:
			rank, last = i, v["score"]
		rows.append({"student": student, "full_name": people.get(student, student), "score": v["score"], "stars": v["stars"], "rank": rank})
	return {
		"metric": ch["metric"],
		"better": "lower" if lower else "higher",
		"tiers": ch["tiers"],
		"students": len(members),
		"rows": rows,
		"hidden": bool(setting and setting.hidden),
		# the same milliseconds-since-the-epoch clock the timed tests use (assess/clock.py), so the page shows them in local time
		"window_start_ms": clock.to_ms(setting.window_start) if setting else None,
		"window_end_ms": clock.to_ms(setting.window_end) if setting else None,
		"reset_on_ms": clock.to_ms(setting.reset_on) if setting else None,
	}


def update_setting(class_name: str, lesson_id: str, task_id: str, *, hidden=None, window_start=None, window_end=None, clear_window=False, reset=False):
	"""Change a class's setting for a challenge. Only what is given changes; nothing is deleted."""
	setting = setting_for(class_name, lesson_id, task_id)
	if setting is None:
		setting = frappe.get_doc({"doctype": "Lab Challenge Setting", "lab_class": class_name, "lesson": lesson_id, "task_id": task_id})
	if hidden is not None:
		setting.hidden = 1 if hidden else 0
	if clear_window:
		setting.window_start = None
		setting.window_end = None
	else:
		if window_start is not None:
			setting.window_start = get_datetime(window_start) if window_start else None
		if window_end is not None:
			setting.window_end = get_datetime(window_end) if window_end else None
	if reset:
		setting.reset_on = now_datetime()
	if setting.get("name"):
		setting.save(ignore_permissions=True)
	else:
		setting.insert(ignore_permissions=True)
	return setting


def challenge_tasks() -> list[dict]:
	"""Every challenge task of the published lessons: [{lesson, lesson_title, task_id, task_type, metric, better, instruction}]."""
	import json

	rows = frappe.db.sql(
		"""select t.parent, t.task_id, t.task_type, t.spec, t.instruction, l.title
		from `tabLab Task` t join `tabLab Lesson` l on l.name = t.parent
		where t.parenttype = 'Lab Lesson' and l.is_published = 1 and t.task_type in %s
		order by l.course, l.sequence_in_course, t.idx""",
		(CHALLENGE_TYPES,),
		as_dict=True,
	)
	out = []
	for r in rows:
		try:
			ch = challenge_of(json.loads(r.spec or "{}"))
		except ValueError:
			ch = None
		if ch:
			out.append(
				{
					"lesson": r.parent,
					"lesson_title": r.title,
					"task_id": r.task_id,
					"task_type": r.task_type,
					"metric": ch["metric"],
					"better": "lower" if lower_is_better(ch) else "higher",
					"instruction": (r.instruction or "")[:200],
				}
			)
	return out
