"""Factories shared by the Code Lab tests. Everything they create lives in the test transaction
(or is removed by tearDown helpers), so tests do not leak into each other."""

import json

import frappe

from codelab.install import STUDENT_ROLE, TEACHER_ROLE, ensure_roles

PY_TESTS = [
	{"label": "Uses print", "sourceIncludes": "print("},
	{"label": "Says hello", "stdoutIncludes": "hello"},
]


def prepare():
	ensure_roles()


def make_user(email: str, roles=(), enabled=1, first_name=None):
	if frappe.db.exists("User", email):
		user = frappe.get_doc("User", email)
	else:
		user = frappe.get_doc(
			{
				"doctype": "User",
				"email": email,
				"first_name": first_name or email.split("@")[0],
				"send_welcome_email": 0,
				"enabled": enabled,
				"user_type": "System User",
			}
		)
		user.insert(ignore_permissions=True)
	user.enabled = enabled
	user.user_type = "System User"
	user.roles = []
	for role in roles:
		user.append("roles", {"role": role})
	user.save(ignore_permissions=True)
	return user.name


def make_student(email):
	return make_user(email, [STUDENT_ROLE])


def make_teacher(email):
	return make_user(email, [TEACHER_ROLE])


def make_track(slug="python", title="Python", sequence=1):
	if frappe.db.exists("Lab Track", slug):
		return slug
	return frappe.get_doc({"doctype": "Lab Track", "title": title, "slug": slug, "sequence": sequence}).insert(ignore_permissions=True).name


def make_course(slug="test-course", title=None, published=1, sequence=50, **extra):
	if frappe.db.exists("Lab Course", slug):
		frappe.delete_doc("Lab Course", slug, force=1, ignore_permissions=True)
	values = {
		"doctype": "Lab Course",
		"slug": slug,
		"title": title or slug.replace("-", " ").title(),
		"category": "Python",
		"icon": "code",
		"accent_color": "blue",
		"grade_band": "Grades 6-8",
		"estimated_hours": 2,
		"sequence": sequence,
		"is_published": published,
	}
	values.update(extra)
	return frappe.get_doc(values).insert(ignore_permissions=True).name


def make_lesson(lesson_id="t-hello", published=1, task_count=2, runtime="python", tests=None, hints=None, track="python", **extra):
	"""A small Python lesson. Task solutions are the string `SOLUTION-<task_id>` so leaks are easy to spot."""
	make_track(track)
	if frappe.db.exists("Lab Lesson", lesson_id):
		frappe.delete_doc("Lab Lesson", lesson_id, force=1, ignore_permissions=True)
	doc = frappe.get_doc(
		{
			"doctype": "Lab Lesson",
			"lesson_id": lesson_id,
			"track": track,
			"title": f"Lesson {lesson_id}",
			"grade": 6,
			"runtime": runtime,
			"story": "A story",
			"starter": "# start\n",
			"is_published": published,
			"tasks": [
				{
					"task_id": f"task{i}",
					"sequence": i,
					"instruction": f"Do thing {i}",
					"hints": json.dumps(hints if hints is not None else ["hint one", "hint two"]),
					"solution": json.dumps({"html": f"SOLUTION-task{i}", "css": "", "js": ""}) if runtime == "web" else f"SOLUTION-task{i}",
					"tests": json.dumps(tests if tests is not None else PY_TESTS),
				}
				for i in range(1, task_count + 1)
			],
			**extra,
		}
	)
	doc.insert(ignore_permissions=True)
	return doc.name


ACTIVITY_TASKS = [
	{
		"task_id": "quiz",
		"task_type": "mcq",
		"spec": {
			"question": "Which one stores files?",
			"options": ["Mouse", "Hard disk", "Speaker"],
			"correct": [1],
			"explanation": "SECRET-EXPLANATION: the hard disk keeps files.",
		},
		"solution": {"selected": [1]},
	},
	{
		"task_id": "spot",
		"task_type": "hotspot",
		"spec": {
			"kind": "email",
			"segments": [
				{"id": "from", "part": "from", "text": "Prize Team <win@prize-club.example>", "suspicious": True, "reason": "SECRET-REASON-FROM"},
				{"id": "hello", "part": "body", "text": "Dear student,", "suspicious": False, "reason": "SECRET-REASON-FINE"},
				{"id": "ask", "part": "body", "text": "Send your password now.", "suspicious": True, "reason": "SECRET-REASON-ASK"},
			],
		},
		"solution": {"selected": ["from", "ask"]},
	},
	{
		"task_id": "story",
		"task_type": "scenario",
		"spec": {
			"start": "n1",
			"nodes": {
				"n1": {
					"text": "A stranger asks where you live.",
					"choices": [
						{"label": "Tell them", "next": "n2", "feedback": "SECRET-FEEDBACK-BAD", "safe": False},
						{"label": "Tell an adult", "next": "n3", "feedback": "SECRET-FEEDBACK-GOOD", "safe": True},
					],
				},
				"n2": {"text": "Oh no.", "end": "unsafe"},
				"n3": {"text": "Safe.", "end": "safe"},
			},
		},
		"solution": {"path": [1]},
	},
]


def make_activity_lesson(lesson_id="t-activity", published=1, track="python", course=None, tasks=None):
	"""A lesson made only of activities. Their specs hold strings starting SECRET- so leaks are easy to spot."""
	make_track(track)
	if frappe.db.exists("Lab Lesson", lesson_id):
		frappe.delete_doc("Lab Lesson", lesson_id, force=1, ignore_permissions=True)
	rows = []
	for i, t in enumerate(tasks or ACTIVITY_TASKS, start=1):
		rows.append(
			{
				"task_id": t["task_id"],
				"sequence": i,
				"task_type": t["task_type"],
				"instruction": f"Activity {i}",
				"hints": json.dumps(["a hint"]),
				"spec": json.dumps(t["spec"]),
				"solution": json.dumps(t["solution"]),
				"tests": "[]",
			}
		)
	values = {
		"doctype": "Lab Lesson",
		"lesson_id": lesson_id,
		"track": track,
		"title": f"Lesson {lesson_id}",
		"grade": 5,
		"runtime": "activity",
		"story": "A story",
		"is_published": published,
		"tasks": rows,
	}
	if course:
		values["course"] = course
	return frappe.get_doc(values).insert(ignore_permissions=True).name


def make_class(title, teacher, students=(), name_suffix=""):
	doc = frappe.get_doc(
		{
			"doctype": "Lab Class",
			"title": title,
			"grade": 6,
			"academic_year": "2026-27",
			"teacher": teacher,
			"students": [{"student": s} for s in students],
		}
	)
	doc.insert(ignore_permissions=True)
	return doc.name


class as_user:
	"""`with as_user("a@x.test"):` runs the block as that user."""

	def __init__(self, user):
		self.user = user

	def __enter__(self):
		self.previous = frappe.session.user
		frappe.set_user(self.user)

	def __exit__(self, *exc):
		frappe.set_user(self.previous)


def make_test(
	teacher,
	classes,
	items=None,
	start=None,
	end=None,
	duration=30,
	published=1,
	allow_hints=0,
	allow_check=0,
	release="After test window closes",
	**extra,
):
	"""A published test that is open now (it opened 10 minutes ago and closes in 60) unless told otherwise.

	Default items: one multiple choice (correct option 1, 2 marks) and one code task (lesson `assess-lesson`, 3 marks).
	"""
	from datetime import timedelta

	from frappe.utils import now_datetime

	now = now_datetime()
	if items is None:
		make_lesson("assess-lesson")
		items = default_items()
	values = {
		"doctype": "Lab Test",
		"title": extra.pop("title", "Unit test"),
		"teacher": teacher,
		"start_datetime": start or now - timedelta(minutes=10),
		"end_datetime": end or now + timedelta(minutes=60),
		"duration_minutes": duration,
		"allow_hints": allow_hints,
		"allow_check_during_test": allow_check,
		"results_release": release,
		"pass_percentage": 40,
		"is_published": published,
		"classes": [{"lab_class": c} for c in classes],
		"items": items,
	}
	values.update(extra)
	return frappe.get_doc(values).insert(ignore_permissions=True)


def default_items():
	return [
		{
			"item_type": "Multiple choice",
			"marks": 2,
			"question": "What does print do?",
			"options": json.dumps(["Nothing", "Shows text", "Deletes files"]),
			"correct_option": 1,
			"explanation": "print shows text on the screen.",
		},
		{"item_type": "Code task", "marks": 3, "lesson": "assess-lesson", "task_id": "task1"},
	]


def item_names(test):
	"""{sequence: item row name} of a test document."""
	return {i.sequence: i.name for i in test.items}


def reset_save_rate_limit():
	"""The autosave limiter counts per user in a 10 second window; tests that save a lot start from zero."""
	frappe.cache().delete_keys("codelab:answer-save")
