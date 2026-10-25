"""Stars and badges for work done before rewards existed.

* Every completed task that is not a challenge gets the stars it would have earned (1 to 3, from its hints, whether the solution
  was viewed and whether the very first attempt passed). A challenge task passed without a score keeps its tier stars if it has
  them and is given 1 otherwise. Stars only go up, so running this twice changes nothing.
* Every student then gets the badges they have earned. Nothing is ever taken away.
"""

import frappe

from codelab import rewards
from codelab.challenges import CHALLENGE_TYPES, challenge_of
from codelab.lessons import loads
from codelab.rewards_rules import task_stars


def execute():
	if not frappe.db.exists("DocType", "Lab Badge Award"):
		return
	tasks = {
		(r.parent, r.task_id): r
		for r in frappe.get_all("Lab Task", filters={"parenttype": "Lab Lesson"}, fields=["parent", "task_id", "task_type", "spec"], limit_page_length=0)
	}
	first_try = _first_attempt_passed()
	students = set()
	rows = frappe.get_all(
		"Lab Task Progress",
		filters={"status": "Completed"},
		fields=["name", "student", "lesson", "task_id", "hints_used", "solution_viewed", "stars"],
		limit_page_length=0,
	)
	for row in rows:
		task = tasks.get((row.lesson, row.task_id))
		if not task:
			continue
		students.add(row.student)
		if task.task_type in CHALLENGE_TYPES and challenge_of(loads(task.spec, {})) is not None:
			stars = max(row.stars or 0, 1)
		else:
			stars = max(
				row.stars or 0,
				task_stars((row.student, row.lesson, row.task_id) in first_try, row.hints_used or 0, bool(row.solution_viewed)),
			)
		if stars != (row.stars or 0):
			frappe.db.set_value("Lab Task Progress", row.name, "stars", stars, update_modified=False)
	for student in sorted(students):
		rewards.sync(student)


def _first_attempt_passed() -> set:
	"""{(student, lesson, task)} whose earliest attempt passed."""
	out = set()
	for student, lesson, task_id, passed in frappe.db.sql(
		"""
		select a.student, a.lesson, a.task_id, a.passed from `tabLab Task Attempt` a
		inner join (
			select student, lesson, task_id, min(creation) as first from `tabLab Task Attempt` group by student, lesson, task_id
		) f on f.student = a.student and f.lesson = a.lesson and f.task_id = a.task_id and f.first = a.creation
		"""
	):
		if passed:
			out.add((student, lesson, task_id))
	return out
