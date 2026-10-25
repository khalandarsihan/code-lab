"""Stars, badges and levels on the server (the rules themselves are in rewards_rules.py).

* **Stars live on `Lab Task Progress.stars`** and are set by `save_attempt`: a challenge task gets the stars of its tier (from the
  marker, see challenges.py); any other task gets 1 to 3 from `task_stars`. They only go up.
* **Badges live on `Lab Badge Award`**, one row per (student, badge, ref), written by `sync` after an attempt is saved and by the
  `backfill_rewards` patch. A badge is never taken away, even if a lesson is later unpublished.
* **Everything a student sees is their own.** Nothing here compares students or names anyone.
* Teachers can switch the display of stars, badges and levels, and the permission for sound effects, off for a class
  (`Lab Class.rewards_enabled` and `.sound_allowed`). A student in several classes is limited by the strictest one.
"""

from datetime import timedelta

import frappe
from frappe.utils import getdate, nowdate

from codelab import stats
from codelab.rewards_rules import badges_earned, level_for, points_for

ROBOT_TYPES = ("robot_grid", "robot_nav")


def _per_day(user: str) -> set:
	today = getdate(nowdate())
	return {
		getdate(day)
		for (day,) in frappe.db.sql(
			"select distinct date(attempted_on) from `tabLab Task Attempt` where student = %s and attempted_on >= %s",
			(user, today - timedelta(days=400)),
		)
	}


def facts_for(user: str) -> dict:
	"""What the badge rules look at, worked out from the student's own progress rows (published lessons only)."""
	rows = frappe.db.sql(
		"""
		select p.lesson, p.task_id, p.stars, p.best_score, t.task_type
		from `tabLab Task Progress` p
		inner join `tabLab Lesson` l on l.name = p.lesson and l.is_published = 1
		inner join `tabLab Task` t on t.parent = p.lesson and t.parenttype = 'Lab Lesson' and t.task_id = p.task_id
		where p.student = %s and p.status = 'Completed'
		""",
		(user,),
		as_dict=True,
	)
	per_lesson: dict = {}
	for r in rows:
		per_lesson[r.lesson] = per_lesson.get(r.lesson, 0) + 1

	totals = dict(
		frappe.db.sql(
			"""
			select t.parent, count(*) from `tabLab Task` t
			inner join `tabLab Lesson` l on l.name = t.parent and l.is_published = 1
			where t.parenttype = 'Lab Lesson' group by t.parent
			"""
		)
	)
	lessons = frappe.get_all("Lab Lesson", filters={"is_published": 1}, fields=["name", "course"])
	done_lessons = {x.name for x in lessons if totals.get(x.name) and per_lesson.get(x.name, 0) >= totals[x.name]}
	by_course: dict = {}
	for x in lessons:
		if x.course and totals.get(x.name):
			by_course.setdefault(x.course, []).append(x.name)
	completed_courses = [c for c, names in by_course.items() if all(n in done_lessons for n in names)]

	stars = [int(r.stars or 0) for r in rows]
	return {
		"completed_tasks": len(rows),
		"completed_lessons": len(done_lessons),
		"completed_courses": completed_courses,
		"total_stars": sum(stars),
		"three_star_tasks": sum(1 for s in stars if s >= 3),
		"two_plus_star_tasks": sum(1 for s in stars if s >= 2),
		"robot_passed": any(r.task_type in ROBOT_TYPES for r in rows),
		"challenge_gold": any(r.best_score and (r.stars or 0) >= 3 for r in rows),
		"sumo_passed": any(r.task_type == "robot_sumo" for r in rows),
		"circuit_passed": any(r.task_type == "circuit" for r in rows),
		"streak_days": stats.current_streak(_per_day(user), getdate(nowdate())),
	}


def _awards(user: str) -> list:
	return frappe.get_all(
		"Lab Badge Award",
		filters={"student": user},
		fields=["badge", "ref", "awarded_on"],
		order_by="awarded_on asc, creation asc",
		limit_page_length=0,
	)


def sync(user: str) -> list[dict]:
	"""Award every badge the student has now earned and does not have yet. Returns the new ones: [{"badge", "ref"}]."""
	have = {(a.badge, a.ref or None) for a in _awards(user)}
	new = []
	for badge, ref in badges_earned(facts_for(user)):
		if (badge, ref) in have:
			continue
		frappe.db.savepoint("codelab_award")
		try:
			frappe.get_doc({"doctype": "Lab Badge Award", "student": user, "badge": badge, "ref": ref}).insert(ignore_permissions=True)
		except frappe.DuplicateEntryError:  # a parallel request awarded it first
			frappe.db.rollback(save_point="codelab_award")
			continue
		new.append({"badge": badge, "ref": ref})
	return new


def student_options(user: str) -> dict:
	"""{"rewards": bool, "sound": bool}: what the student's classes allow. A student in no class is allowed everything."""
	rows = frappe.db.sql(
		"""
		select c.rewards_enabled, c.sound_allowed from `tabLab Class` c
		inner join `tabLab Class Student` cs on cs.parent = c.name and cs.parenttype = 'Lab Class'
		where cs.student = %s
		""",
		(user,),
	)
	# a missing value (a class made before these fields existed) means "allowed"
	return {
		"rewards": all(r[0] is None or r[0] for r in rows),
		"sound": all(r[1] is None or r[1] for r in rows),
	}


def summary(user: str) -> dict:
	"""Everything the rewards display needs. With rewards switched off for the student the numbers are not sent at all."""
	options = student_options(user)
	if not options["rewards"]:
		return {"enabled": False, "sound_allowed": options["sound"]}
	facts = facts_for(user)
	points = points_for(facts["completed_tasks"], facts["total_stars"])
	return {
		"enabled": True,
		"sound_allowed": options["sound"],
		"tasks": facts["completed_tasks"],
		"stars": facts["total_stars"],
		"points": points,
		"level": level_for(points),
		"badges": [{"badge": a.badge, "ref": a.ref, "awarded_on": str(a.awarded_on) if a.awarded_on else None} for a in _awards(user)],
	}
