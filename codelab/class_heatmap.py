"""Whitelisted API for the teacher's class heatmap (students x tasks of one course). Re-exported from codelab.api."""

import frappe
from frappe import _

from codelab import heatmap
from codelab.exceptions import InvalidAttempt
from codelab.guards import require_teacher, text_arg
from codelab.institutes import can_access_class, class_roster, handle_for, handles_for, resolve_handle
from codelab.lessons import task_view_fields
from codelab.translations_util import pick


def _own_class(user: str, class_name) -> frappe._dict:
	class_name = text_arg(class_name, "class_name", 140)
	cls = frappe.db.get_value("Lab Class", class_name, ["name", "title", "grade", "teacher", "institute"], as_dict=True)
	if not cls or not can_access_class(user, class_name):
		frappe.throw(_("Class {0} was not found.").format(class_name), frappe.DoesNotExistError)
	return cls


def heatmap_courses(limit: set | None = None) -> list:
	"""Published courses that have lessons (the ones a heatmap can show), limited to `limit` when a student only has some courses."""
	return [
		c
		for c in frappe.get_all("Lab Course", filters={"is_published": 1}, fields=["name", "title"], order_by="sequence asc, title asc")
		if (limit is None or c.name in limit) and frappe.db.exists("Lab Lesson", {"course": c.name, "is_published": 1})
	]


def one_student_heatmap(student: str, course, thresholds: dict, limit: set | None = None) -> dict:
	"""The heatmap of one student across the tasks of one course (the first course when none is named), in the class heatmap's shape."""
	courses = heatmap_courses(limit)
	if course:
		course = text_arg(course, "course", 140)
		if course not in {c.name for c in courses}:
			frappe.throw(_("Course {0} was not found.").format(course), frappe.DoesNotExistError)
	elif courses:
		course = courses[0].name
	tasks = _course_tasks(course) if course else []
	handle = handle_for(student)
	people = frappe.db.get_value("User", student, "full_name") or student
	rows = {(handle, lesson, task): v for (_s, lesson, task), v in _progress_rows([student], sorted({t["lesson"] for t in tasks})).items()}
	result = heatmap.build([{"user": handle, "full_name": people}], tasks, rows, thresholds)
	return {"course": course, "courses": [{"slug": c.name, "title": c.title} for c in courses], "thresholds": thresholds, "tasks": tasks, **result}


def _students(class_name: str) -> list[dict]:
	users = class_roster([class_name])[class_name]
	people = {u.name: u.full_name for u in frappe.get_all("User", filters={"name": ["in", users or [""]]}, fields=["name", "full_name"])}
	# `user` is what a teacher sees (the username); `_id` is the account, used for the queries and never sent out
	handles = handles_for(users)
	students = [{"user": handles[u], "full_name": people.get(u) or u, "_id": u} for u in users]
	return sorted(students, key=lambda s: s["full_name"].lower())


def _course_tasks(course: str) -> list[dict]:
	lessons = frappe.get_all(
		"Lab Lesson",
		filters={"course": course, "is_published": 1},
		fields=["name", "title", "runtime", "translations"],
		order_by="sequence_in_course asc, sequence asc",
	)
	tasks = []
	for lesson in lessons:
		for task_id, sequence in frappe.db.sql(
			"select task_id, sequence from `tabLab Task` where parenttype = 'Lab Lesson' and parent = %s order by sequence, idx",
			(lesson.name,),
		):
			tasks.append({"lesson": lesson.name, "lesson_title": pick(lesson.translations, "title", lesson.title), "runtime": lesson.runtime, "task_id": task_id, "number": sequence})
	return tasks


@frappe.whitelist(allow_guest=True)
def get_class_heatmap(class_name, course=None, stuck_attempts=None, stuck_time_multiple=None):
	"""Everything the heatmap draws, in one call: students x the tasks of one course, with a state per cell and a summary.

	`stuck_attempts` (default 5) and `stuck_time_multiple` (default 3, 0 = off) are the thresholds for the "stuck" state.
	"""
	user = require_teacher()
	cls = _own_class(user, class_name)
	try:
		thresholds = heatmap.clean_thresholds(stuck_attempts, stuck_time_multiple)
	except ValueError as e:
		raise InvalidAttempt(str(e)) from None

	courses = [
		c
		for c in frappe.get_all("Lab Course", filters={"is_published": 1}, fields=["name", "title"], order_by="sequence asc, title asc")
		if frappe.db.exists("Lab Lesson", {"course": c.name, "is_published": 1})
	]
	if course:
		course = text_arg(course, "course", 140)
		if course not in {c.name for c in courses}:
			frappe.throw(_("Course {0} was not found.").format(course), frappe.DoesNotExistError)
	elif courses:
		course = courses[0].name

	students = _students(cls.name)
	tasks = _course_tasks(course) if course else []
	handles = {s["_id"]: s["user"] for s in students}
	rows = {(handles[st], lesson, task): v for (st, lesson, task), v in _progress_rows(list(handles), sorted({t["lesson"] for t in tasks})).items()}
	result = heatmap.build(students, tasks, rows, thresholds)
	return {
		"class": {"name": cls.name, "title": cls.title, "grade": cls.grade},
		"course": course,
		"courses": [{"slug": c.name, "title": c.title} for c in courses],
		"thresholds": thresholds,
		"tasks": tasks,
		**result,
	}


def _progress_rows(students: list[str], lessons: list[str]) -> dict:
	if not students or not lessons:
		return {}
	rows = {}
	for student, lesson, task_id, attempts, status, hints, seconds, viewed in frappe.db.sql(
		"""
		select student, lesson, task_id, attempts, status, hints_used, time_spent_seconds, solution_viewed
		from `tabLab Task Progress` where student in %s and lesson in %s
		""",
		(students, lessons),
	):
		rows[(student, lesson, task_id)] = {
			"attempts": attempts or 0,
			"passed": status == "Completed",
			"attempts_to_pass": None,
			"time_spent_seconds": seconds or 0,
			"hints_used": hints or 0,
			"solution_viewed": bool(viewed),
		}
	# How many attempts it took to get the first pass: attempts up to and including that one.
	for student, lesson, task_id, n in frappe.db.sql(
		"""
		select a.student, a.lesson, a.task_id, count(*)
		from `tabLab Task Attempt` a
		inner join `tabLab Task Progress` p
			on p.student = a.student and p.lesson = a.lesson and p.task_id = a.task_id
		where p.status = 'Completed' and a.attempted_on <= p.first_passed_on
			and a.student in %s and a.lesson in %s
		group by a.student, a.lesson, a.task_id
		""",
		(students, lessons),
	):
		if (student, lesson, task_id) in rows:
			rows[(student, lesson, task_id)]["attempts_to_pass"] = n
	return rows


def cell_payload(student: str, lesson: str, task_id: str, institute: str) -> dict:
	"""One heatmap cell in detail: the student's attempts at the task, time, hints and the latest submitted code (read-only)."""
	attempts = frappe.get_all(
		"Lab Task Attempt",
		filters={"student": student, "lesson": lesson, "task_id": task_id, "institute": institute},
		fields=["name", "attempted_on", "passed", "tests_passed", "tests_total", "time_spent_seconds", "hints_used"],
		order_by="attempted_on asc, creation asc",
	)
	progress = frappe.db.get_value(
		"Lab Task Progress",
		{"student": student, "lesson": lesson, "task_id": task_id},
		["status", "attempts", "hints_used", "time_spent_seconds", "solution_viewed", "first_passed_on"],
		as_dict=True,
	)
	latest = attempts[-1] if attempts else None
	runtime, lesson_title = frappe.db.get_value("Lab Lesson", lesson, ["runtime", "title"]) or ("python", lesson)
	return {
		"student": handle_for(student),
		"full_name": frappe.db.get_value("User", student, "full_name") or student,
		"lesson": lesson,
		"lesson_title": lesson_title,
		"task_id": task_id,
		"runtime": runtime,
		"status": progress.status if progress else "Not started",
		"attempts": [
			{
				"attempt": a.name,
				"attempted_on": str(a.attempted_on),
				"passed": bool(a.passed),
				"tests_passed": a.tests_passed,
				"tests_total": a.tests_total,
				"time_spent_seconds": a.time_spent_seconds or 0,
			}
			for a in attempts
		],
		"time_spent_seconds": progress.time_spent_seconds if progress else 0,
		"hints_used": progress.hints_used if progress else 0,
		"solution_viewed": bool(progress.solution_viewed) if progress else False,
		"first_passed_on": str(progress.first_passed_on) if progress and progress.first_passed_on else None,
		"latest_code": frappe.db.get_value("Lab Task Attempt", latest.name, "code") if latest else None,
		"latest_attempt_on": str(latest.attempted_on) if latest else None,
		**task_view_fields(lesson, task_id),  # an activity: its type and public spec, to show the answer in words
	}


@frappe.whitelist(allow_guest=True)
def get_heatmap_cell(class_name, student, lesson, task_id):
	"""One cell in detail: the student's attempts at the task, time, hints, and the latest submitted code (read-only)."""
	user = require_teacher()
	cls = _own_class(user, class_name)
	student = resolve_handle(text_arg(student, "student", 140)) or ""
	lesson = text_arg(lesson, "lesson", 140)
	task_id = text_arg(task_id, "task_id", 140)
	if student not in {s["_id"] for s in _students(cls.name)}:
		frappe.throw(_("{0} is not in this class.").format(student), frappe.DoesNotExistError)
	if not frappe.db.exists("Lab Task", {"parent": lesson, "parenttype": "Lab Lesson", "task_id": task_id}):
		frappe.throw(_("Task {0} was not found.").format(task_id), frappe.DoesNotExistError)

	return cell_payload(student, lesson, task_id, cls.institute)
