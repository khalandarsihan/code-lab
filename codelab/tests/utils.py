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


def make_class(title, teacher, students=(), name_suffix="", institute=None, co_teachers=(), **extra):
	values = {
		"doctype": "Lab Class",
		"title": title,
		"grade": 6,
		"academic_year": "2026-27",
		"teacher": teacher,
		"students": [{"student": s} for s in students],
		"teachers": [{"teacher": t} for t in co_teachers],
		**extra,
	}
	if institute:
		values["institute"] = institute
	doc = frappe.get_doc(values)
	doc.insert(ignore_permissions=True)
	return doc.name


def make_institute(code, title=None, **extra):
	"""An institute (or the existing one with this code). Rolled back with the test transaction."""
	if frappe.db.exists("Lab Institute", code):
		return code
	return frappe.get_doc({"doctype": "Lab Institute", "code": code, "title": title or f"Institute {code}", **extra}).insert(ignore_permissions=True).name


def make_member(user, institute, role, **extra):
	"""A membership (reactivated if one exists). Returns the user, so calls can be nested."""
	from codelab.institutes import add_membership

	add_membership(user, institute, role, **extra)
	return user


def make_person(email, institute, role, **extra):
	"""A user that has no legacy roles, only a membership in `institute` (the role follows from the membership)."""
	make_user(email, [])
	return make_member(email, institute, role, **extra)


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


# ---------------------------------------------------------------------------
# certificates
# ---------------------------------------------------------------------------
TEST_SIGNING_KEY = "unit-test-signing-key-" + "k" * 16


def set_signing_key(key=TEST_SIGNING_KEY):
	"""Give the site a certificate signing key for the rest of the test (frappe.conf is reset between requests)."""
	frappe.conf.codelab_certificate_key = key


def make_organisation(title="Test Academy", **extra):
	"""A plain organisation (no logo: the renderer then prints the title) that tests can issue certificates from."""
	if frappe.db.exists("Lab Organisation", {"title": title}):
		return frappe.db.get_value("Lab Organisation", {"title": title}, "name")
	values = {
		"doctype": "Lab Organisation",
		"title": title,
		"short_name": title,
		"accent_primary": "#7B27C4",
		"accent_secondary": "#20293A",
		"signatory_name": "Test Signatory",
		"signatory_title": "Lead Instructor",
		"footer_text": "Learning platform by Hira Computing Systems",
		"tagline_line_2": "A unit of Mahad Al-Ithqaan Educational Trust",
	}
	values.update(extra)
	return frappe.get_doc(values).insert(ignore_permissions=True).name


def complete_course(student, lesson_ids, status="Completed"):
	"""Progress rows marking every task of the lessons as passed by the student."""
	for lesson in lesson_ids:
		for task_id in frappe.get_all("Lab Task", filters={"parent": lesson, "parenttype": "Lab Lesson"}, pluck="task_id"):
			frappe.get_doc(
				{
					"doctype": "Lab Task Progress",
					"student": student,
					"lesson": lesson,
					"task_id": task_id,
					"status": status,
					"attempts": 1,
					"first_passed_on": frappe.utils.now_datetime() if status == "Completed" else None,
				}
			).insert(ignore_permissions=True)


def final_test_items(marks_total=20):
	"""A test of `marks_total` one-mark multiple-choice questions (answer 1 is right): marked on submit, no marker needed."""
	return [
		{
			"item_type": "Multiple choice",
			"marks": 1,
			"question": f"Question {i}?",
			"options": json.dumps(["No", "Yes", "Maybe"]),
			"correct_option": 1,
			"explanation": "",
		}
		for i in range(1, marks_total + 1)
	]


def take_final_test(student, test, correct):
	"""The student answers the first `correct` questions right and the rest wrong, then submits. Returns the attempt name."""
	from codelab import api

	ids = item_names(test)
	with as_user(student):
		attempt = api.start_test(test.name)["attempt"]
		for sequence, item in ids.items():
			api.save_answer(attempt, item, "1" if sequence <= correct else "0")
		api.submit_test(attempt)
	return attempt


_renderer_state = {}


def renderer_or_skip(test):
	"""Skip a test that draws a certificate when Chromium is not installed. CI sets CODELAB_REQUIRE_RENDERER=1, which makes it a failure."""
	import os

	if "error" not in _renderer_state:
		try:
			from codelab.certificates import render

			with render.Renderer():
				pass
			_renderer_state["error"] = None
		except Exception as e:  # noqa: BLE001
			_renderer_state["error"] = str(e)
	if _renderer_state["error"]:
		if os.environ.get("CODELAB_REQUIRE_RENDERER"):
			test.fail(f"Chromium is required for the render tests: {_renderer_state['error']}")
		test.skipTest(f"Chromium is not available: {_renderer_state['error'][:100]}")
