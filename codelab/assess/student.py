"""Whitelisted API for students taking tests. Re-exported from codelab.api so the URLs are
`/api/method/codelab.api.<name>`.

What a student never receives: MCQ correct answers (until their result is released), code-task
solutions (ever), and other students' data. Times are decided here; the browser only draws them.
"""

import json
from datetime import timedelta

import frappe
from frappe import _
from frappe.utils import get_datetime

from codelab.assess import clock, rules, service
from codelab.constants import CLOSED_TEST_VISIBLE_DAYS
from codelab.exceptions import ResultNotReleased
from codelab.guards import require_user, text_arg
from codelab.institutes import active_institute
from codelab.lessons import decode_code, loads, split_skills, sql_replay, task_view_fields
from codelab.taskspec import is_activity, public_spec
from codelab.translations_util import has_translation, pick, request_language


# ---------------------------------------------------------------------------
# cards for the home page and the intro page
# ---------------------------------------------------------------------------
def _item_counts(tests: list[str]) -> dict:
	if not tests:
		return {}
	return dict(
		frappe.db.sql(
			"select parent, count(*) from `tabLab Test Item` where parenttype = 'Lab Test' and parent in %s group by parent",
			(list(tests),),
		)
	)


def _course_titles(slugs) -> dict:
	slugs = [s for s in set(slugs) if s]
	if not slugs:
		return {}
	return dict(frappe.get_all("Lab Course", filters={"name": ["in", slugs]}, fields=["name", "title"], as_list=True))


def _card(row, status, attempt, counts, courses) -> dict:
	released = bool(attempt and attempt.released)
	state = rules.student_state(status, attempt.status if attempt else None, released)
	card = {
		"id": row.name,
		"title": row.title,
		"course": row.course,
		"course_title": courses.get(row.course),
		"start_datetime": clock.iso(row.start_datetime),
		"end_datetime": clock.iso(row.end_datetime),
		"start_ms": clock.to_ms(row.start_datetime),
		"end_ms": clock.to_ms(row.end_datetime),
		"duration_minutes": row.duration_minutes,
		"status": status,
		"state": state,
		"item_count": counts.get(row.name, 0),
		"total_marks": row.total_marks or 0,
		"attempt": attempt.name if attempt else None,
		"attempt_status": attempt.status if attempt else None,
		"deadline_ms": clock.to_ms(attempt.deadline) if attempt else None,
		"can_start": state == rules.STATE_OPEN,
	}
	if state == rules.STATE_RESULT:
		card["result"] = {
			"percentage": attempt.percentage or 0,
			"passed": rules.is_pass(attempt.percentage or 0, row.pass_percentage),
		}
	return card


def student_tests(user: str, include_old: bool = False) -> list[dict]:
	"""Published tests for this student's classes (plus any they already started), newest-relevant first."""
	classes = service.student_class_names(user)
	assigned = set(
		frappe.get_all("Lab Test Class", filters={"parenttype": "Lab Test", "lab_class": ["in", classes or [""]]}, pluck="parent")
	)
	attempts = {
		a.test: a
		for a in frappe.get_all(
			"Lab Test Attempt",
			filters={"student": user, "institute": active_institute(user)},
			fields=["name", "test", "status", "deadline", "released", "percentage"],
		)
	}
	names = assigned | set(attempts)
	if not names:
		return []
	rows = frappe.get_all(
		"Lab Test",
		filters={"name": ["in", list(names)], "is_published": 1},
		fields=[
			"name", "title", "course", "is_published", "start_datetime", "end_datetime", "duration_minutes", "pass_percentage",
			"total_marks",
		],
	)  # fmt: skip
	now = clock.now()
	counts = _item_counts([r.name for r in rows])
	courses = _course_titles(r.course for r in rows)
	oldest = now - timedelta(days=CLOSED_TEST_VISIBLE_DAYS)

	cards = []
	for row in rows:
		status = service.status_of(row, now)
		attempt = attempts.get(row.name)
		if attempt and attempt.status == rules.IN_PROGRESS and rules.is_past_deadline(now, get_datetime(attempt.deadline)):
			attempt = service.lazy_finalize(service.attempt_row(attempt.name))
		if status == rules.CLOSED and not include_old and get_datetime(row.end_datetime) < oldest:
			continue
		cards.append((status, row, _card(row, status, attempt, counts, courses)))

	def sort_key(entry):
		status, row, _card_dict = entry
		if status == rules.OPEN:
			return (0, get_datetime(row.end_datetime).timestamp())  # closing soonest first
		if status == rules.SCHEDULED:
			return (1, get_datetime(row.start_datetime).timestamp())  # opening soonest first
		return (2, -get_datetime(row.end_datetime).timestamp())  # most recently closed first

	cards.sort(key=sort_key)
	return [c[2] for c in cards]


@frappe.whitelist(allow_guest=True)
def get_upcoming_tests():
	"""Tests for the 'Upcoming tests' card: open now, opening later, and recently closed (Missed / Submitted / Result)."""
	user = require_user()
	return {"tests": student_tests(user), **clock.server_time()}


@frappe.whitelist(allow_guest=True)
def get_test_intro(test):
	"""Everything the intro page shows. No questions, no answers."""
	user = require_user()
	test = text_arg(test, "test", 140)
	row = service.student_test(user, test)
	status = service.status_of(row)
	existing = service.attempt_for(user, test)
	attempt = service.lazy_finalize(service.attempt_row(existing)) if existing else None
	card = _card(row, status, attempt, _item_counts([test]), _course_titles([row.course]))
	return {
		**card,
		"instructions": row.instructions or "",
		"pass_percentage": row.pass_percentage or 0,
		"allow_hints": bool(row.allow_hints),
		"allow_check_during_test": bool(row.allow_check_during_test),
		"results_release": row.results_release,
		**clock.server_time(),
	}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def start_test(test):
	"""Start (or resume) the student's one attempt. Refused before the window opens, after it closes,
	for students not in an assigned class, and when the attempt was already used."""
	user = require_user()
	test = text_arg(test, "test", 140)
	attempt = service.start_attempt(user, test)
	return {
		"attempt": attempt.name,
		"status": attempt.status,
		"started_at": clock.iso(attempt.started_at),
		"deadline": clock.iso(attempt.deadline),
		"deadline_ms": clock.to_ms(attempt.deadline),
		**clock.server_time(),
	}


# ---------------------------------------------------------------------------
# the session: items without answers or solutions
# ---------------------------------------------------------------------------
def _code_item(item, allow_hints: bool, allow_check: bool) -> dict:
	lesson = frappe.db.get_value(
		"Lab Lesson", item.lesson, ["name", "title", "runtime", "database", "starter", "story", "track", "translations"], as_dict=True
	)
	tasks = frappe.get_all(
		"Lab Task",
		filters={"parent": item.lesson, "parenttype": "Lab Lesson", "parentfield": "tasks"},
		fields=["task_id", "sequence", "instruction", "example", "hints", "starter", "tests", "skills", "solution", "translations", "task_type", "spec"],
		order_by="sequence asc, idx asc",
	)
	index = next((i for i, t in enumerate(tasks) if t.task_id == item.task_id), None)
	task = tasks[index]
	runtime = lesson.runtime
	if is_activity(task.task_type):
		return _activity_item(item, lesson, task, allow_hints)
	out_task = {"id": task.task_id, "instruction": pick(task.translations, "instruction", task.instruction)}
	if request_language():
		out_task["translated"] = has_translation(task.translations, "instruction")
	if task.example:
		out_task["example"] = task.example
	if task.starter:
		out_task["starter"] = task.starter
	if task.skills:
		out_task["skills"] = split_skills(task.skills)
	out_task["hints"] = pick(task.translations, "hints", loads(task.hints, [])) if allow_hints else []
	# Tests go to the browser only when students may use Check. Otherwise nothing about them leaves the server.
	out_task["tests"] = loads(task.tests, []) if allow_check else []
	payload = {
		"id": item.name,
		"sequence": item.sequence,
		"type": "code",
		"marks": item.marks,
		"lesson_id": lesson.name,
		"lesson_title": pick(lesson.translations, "title", lesson.title),
		"runtime": runtime,
		"story": lesson.story or "",
		"starter": decode_code(runtime, lesson.starter),
		"task": out_task,
	}
	if runtime == "sql":
		payload["database"] = lesson.database
		# Earlier tasks that change data must be replayed before this one runs (as in a normal lesson).
		payload["replay"] = [r for r in (sql_replay(t.solution) for t in tasks[:index]) if r]
	return payload


def _activity_item(item, lesson, task, allow_hints: bool) -> dict:
	"""A non-code task in a test: the instruction and the PUBLIC spec. Correct answers, reasons and goals stay on the server;
	"Check my work" (when the test allows it) goes through codelab.api.check_task."""
	out_task = {"id": task.task_id, "instruction": pick(task.translations, "instruction", task.instruction), "tests": []}
	if request_language():
		out_task["translated"] = has_translation(task.translations, "instruction")
	out_task["hints"] = pick(task.translations, "hints", loads(task.hints, [])) if allow_hints else []
	return {
		"id": item.name,
		"sequence": item.sequence,
		"type": "task",
		"marks": item.marks,
		"lesson_id": lesson.name,
		"lesson_title": pick(lesson.translations, "title", lesson.title),
		"task_type": task.task_type,
		"spec": public_spec(task.task_type, loads(task.spec, {})),
		"task": out_task,
	}


def _mcq_item(item) -> dict:
	return {
		"id": item.name,
		"sequence": item.sequence,
		"type": "mcq",
		"marks": item.marks,
		"question": item.question or "",
		"options": loads(item.options, []),
	}


def build_items(test: str, allow_hints: bool, allow_check: bool) -> list[dict]:
	"""The items as a student gets them: no correct answers, no solutions."""
	return [
		_code_item(i, allow_hints, allow_check) if i.item_type == rules.ITEM_CODE else _mcq_item(i)
		for i in service.items_of(test)
	]


@frappe.whitelist(allow_guest=True)
def get_test_session(test):
	"""The questions of the student's own running attempt, their saved answers, and the server's clock.

	Past the deadline the attempt is closed here first and `finished` is true (no questions are sent).
	"""
	user = require_user()
	test = text_arg(test, "test", 140)
	row = service.student_test(user, test)
	existing = service.attempt_for(user, test)
	if not existing:
		frappe.throw(_("Start the test first."), frappe.DoesNotExistError)
	attempt = service.lazy_finalize(service.attempt_row(existing))
	base = {
		"attempt": attempt.name,
		"test": test,
		"title": row.title,
		"status": attempt.status,
		"started_at": clock.iso(attempt.started_at),
		"deadline": clock.iso(attempt.deadline),
		"deadline_ms": clock.to_ms(attempt.deadline),
		"auto_submitted": bool(attempt.auto_submitted),
		**clock.server_time(),
	}
	if attempt.status != rules.IN_PROGRESS:
		return {**base, "finished": True, "items": [], "answers": {}}

	allow_hints, allow_check = bool(row.allow_hints), bool(row.allow_check_during_test)
	items = build_items(test, allow_hints, allow_check)
	answers = {a.item: a.answer or "" for a in service.answers_of(attempt.name)}
	return {
		**base,
		"finished": False,
		"instructions": row.instructions or "",
		"allow_hints": allow_hints,
		"allow_check": allow_check,
		"duration_minutes": row.duration_minutes,
		"focus_lost_count": attempt.focus_lost_count or 0,
		"items": items,
		"answers": answers,
	}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def save_answer(attempt, item, answer=""):
	"""Autosave one answer. Rejected (409) after the deadline or once submitted; rate limited."""
	user = require_user()
	attempt = text_arg(attempt, "attempt", 140)
	item = text_arg(item, "item", 140)
	service.check_save_rate(user)
	return service.save_answer(user, attempt, item, answer)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def record_focus_lost(attempt):
	"""The student left the test tab or window. Counted for the teacher; never a penalty."""
	user = require_user()
	service.check_save_rate(user)
	return service.record_focus_lost(user, text_arg(attempt, "attempt", 140))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def submit_test(attempt):
	"""Submit the attempt. Safe to call again; after the deadline it counts as auto-submitted at the deadline."""
	user = require_user()
	row = service.own_attempt(user, text_arg(attempt, "attempt", 140), for_update=True)
	row = service.submit(row)
	return {
		"attempt": row.name,
		"status": row.status,
		"auto_submitted": bool(row.auto_submitted),
		"submitted_at": clock.iso(row.submitted_at),
		**clock.server_time(),
	}


# ---------------------------------------------------------------------------
# the result (only when released)
# ---------------------------------------------------------------------------
def _safe_details(raw, runtime_hidden=True) -> dict | None:
	"""Per-test pass/fail with labels only. Anything else in the stored details is dropped."""
	try:
		details = json.loads(raw) if raw else None
	except ValueError:
		return None
	if not isinstance(details, dict):
		return None
	out = {}
	for key in ("tests_passed", "tests_total", "note", "error", "correct"):
		if key in details:
			out[key] = details[key]
	if isinstance(details.get("task"), dict):  # an activity's own feedback (stored by the marker; safe after release)
		out["task"] = details["task"]
	out["tests"] = [
		{"label": str(t.get("label", ""))[:200], "pass": bool(t.get("pass"))}
		for t in details.get("tests", [])
		if isinstance(t, dict)
	]
	return out


@frappe.whitelist(allow_guest=True)
def get_test_result(attempt):
	"""The student's result. 409 until it is released and marked."""
	user = require_user()
	row = service.lazy_finalize(service.own_attempt(user, text_arg(attempt, "attempt", 140)))
	test = service.test_row(row.test)
	service.release_if_due(row.name, test)
	row = service.attempt_row(row.name)
	if not row.released or row.status in (rules.IN_PROGRESS,):
		raise ResultNotReleased(_("Your result is not available yet."))
	if row.status != rules.MARKED:
		raise ResultNotReleased(_("Your test is still being marked."))

	answers = {a.item: a for a in service.answers_of(row.name)}
	items = []
	for item in service.items_of(row.test):
		a = answers.get(item.name)
		entry = {
			"id": item.name,
			"sequence": item.sequence,
			"type": "mcq" if item.item_type == rules.ITEM_MCQ else "code",
			"marks": item.marks,
			"score": (a.final_score if a and a.final_score is not None else 0),
			"teacher_comment": (a.teacher_comment if a else None) or "",
			"answer": (a.answer if a else "") or "",
		}
		if item.item_type == rules.ITEM_MCQ:
			entry.update(
				question=item.question or "",
				options=loads(item.options, []),
				correct_option=item.correct_option,
				explanation=item.explanation or "",
			)
		else:
			lesson_title, runtime = frappe.db.get_value("Lab Lesson", item.lesson, ["title", "runtime"])
			instruction = frappe.db.get_value(
				"Lab Task", {"parent": item.lesson, "parenttype": "Lab Lesson", "task_id": item.task_id}, "instruction"
			)
			entry.update(
				lesson_title=lesson_title,
				runtime=runtime,
				instruction=instruction or "",
				feedback=_safe_details(a.auto_details if a else None),
				**task_view_fields(item.lesson, item.task_id),  # an activity: its type and public spec, to show the answer in words
			)
		items.append(entry)

	pct = row.percentage or 0
	return {
		"attempt": row.name,
		"test": row.test,
		"title": test.title,
		"total_score": row.total_score or 0,
		"max_score": row.max_score or 0,
		"percentage": pct,
		"pass_percentage": test.pass_percentage or 0,
		"passed": rules.is_pass(pct, test.pass_percentage),
		"teacher_comment": row.teacher_comment or "",
		"submitted_at": clock.iso(row.submitted_at),
		"auto_submitted": bool(row.auto_submitted),
		"items": items,
	}
