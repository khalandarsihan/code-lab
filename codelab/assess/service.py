"""The server side of a timed test: who may start, the deadline, autosave, submit, auto-submit, scoring.

Every rule lives here and is checked on the server. The browser sends ids and answers; it never
sends times, scores or "is this allowed". All writes use ignore_permissions because students and
teachers have no DocType permission on tests or attempts (they go through the whitelisted API).
"""

import json

import frappe
from frappe import _
from frappe.utils import get_datetime

from codelab.assess import clock, rules
from codelab.constants import DEFAULT_ANSWER_SAVE_LIMIT, MAX_ACTIVITY_ANSWER_CHARS, MAX_CODE_CHARS
from codelab.exceptions import AlreadyAttempted, DeadlinePassed, InvalidAttempt, TestClosed, TestNotOpen
from codelab.institutes import active_institute
from codelab.lessons import loads
from codelab.taskspec import is_activity


# ---------------------------------------------------------------------------
# finding things (a missing and a not-yours record look the same: 404)
# ---------------------------------------------------------------------------
def not_found(what: str, name: str):
	frappe.throw(_("{0} {1} was not found.").format(what, name), frappe.DoesNotExistError)


def student_class_names(student: str) -> list[str]:
	"""The classes the student is in, in the institute they are working in (a student of two institutes sees one at a time)."""
	from codelab.institutes import student_class_names as in_active_institute

	return in_active_institute(student)


def test_classes(test: str) -> list[str]:
	return frappe.get_all(
		"Lab Test Class", filters={"parent": test, "parenttype": "Lab Test"}, pluck="lab_class", order_by="idx"
	)


def is_assigned(student: str, test: str) -> bool:
	mine = set(student_class_names(student))
	return bool(mine and mine & set(test_classes(test)))


def test_row(test: str) -> frappe._dict | None:
	return frappe.db.get_value(
		"Lab Test",
		test,
		[
			"name", "title", "teacher", "course", "is_published", "start_datetime", "end_datetime", "duration_minutes",
			"pass_percentage", "instructions", "allow_hints", "allow_check_during_test", "results_release", "total_marks",
		],
		as_dict=True,
	)  # fmt: skip


def status_of(test_row, now=None) -> str:
	return rules.test_status(
		bool(test_row.is_published),
		get_datetime(test_row.start_datetime),
		get_datetime(test_row.end_datetime),
		now or clock.now(),
	)


def student_test(student: str, test: str) -> frappe._dict:
	"""A published test this student is in a class for. Anything else is a 404 (nothing about drafts leaks)."""
	row = test_row(test) if isinstance(test, str) and test else None
	here = active_institute(student)
	attempt = frappe.db.exists("Lab Test Attempt", {"student": student, "test": test, "institute": here}) if row else None
	if not row or not (attempt or (row.is_published and is_assigned(student, test))):
		not_found(_("Test"), str(test))
	return row


def items_of(test: str) -> list[frappe._dict]:
	return frappe.get_all(
		"Lab Test Item",
		filters={"parent": test, "parenttype": "Lab Test", "parentfield": "items"},
		fields=["name", "sequence", "item_type", "marks", "lesson", "task_id", "question", "options", "correct_option", "explanation"],
		order_by="sequence asc, idx asc",
	)  # fmt: skip


def attempt_row(attempt: str) -> frappe._dict | None:
	return frappe.db.get_value(
		"Lab Test Attempt",
		attempt,
		[
			"name", "student", "test", "status", "started_at", "deadline", "submitted_at", "auto_submitted", "total_score",
			"max_score", "percentage", "released", "focus_lost_count", "teacher_comment", "marked_on", "marking_error",
		],
		as_dict=True,
	)  # fmt: skip


def own_attempt(student: str, attempt, for_update: bool = False) -> frappe._dict:
	"""The attempt, if it is this student's. Someone else's attempt looks like a missing one."""
	if not isinstance(attempt, str) or not attempt:
		not_found(_("Attempt"), str(attempt))
	owner, institute = frappe.db.get_value("Lab Test Attempt", attempt, ["student", "institute"], for_update=for_update) or (None, None)
	if owner != student or institute != active_institute(student):
		not_found(_("Attempt"), attempt)
	return attempt_row(attempt)


def attempt_for(student: str, test: str):
	return frappe.db.get_value("Lab Test Attempt", {"student": student, "test": test, "institute": active_institute(student)}, "name")


# ---------------------------------------------------------------------------
# starting
# ---------------------------------------------------------------------------
def start_attempt(student: str, test: str) -> frappe._dict:
	"""Create the student's one attempt. Server checks: assigned, inside the window, not tried before."""
	row = student_test(student, test)
	existing = attempt_for(student, test)
	now = clock.now()
	status = status_of(row, now)

	if existing:
		current = lazy_finalize(attempt_row(existing))
		if current.status == rules.IN_PROGRESS:
			return current  # a reload or a second tab: carry on with the same attempt
		raise AlreadyAttempted(_("You have already taken this test."))
	if status == rules.SCHEDULED:
		raise TestNotOpen(_("This test has not opened yet."))
	if status == rules.CLOSED:
		raise TestClosed(_("This test is closed."))

	deadline = rules.attempt_deadline(now, int(row.duration_minutes), get_datetime(row.end_datetime))
	frappe.db.savepoint("codelab_start_test")
	try:
		doc = frappe.get_doc(
			{
				"doctype": "Lab Test Attempt",
				"student": student,
				"test": test,
				"status": rules.IN_PROGRESS,
				"started_at": now,
				"deadline": deadline,
				"max_score": row.total_marks,
				"released": 0,
				"focus_lost_count": 0,
			}
		).insert(ignore_permissions=True)
	except (frappe.DuplicateEntryError, frappe.UniqueValidationError):
		# Two requests at once: the other one won. Use its attempt.
		frappe.db.rollback(save_point="codelab_start_test")
		return attempt_row(attempt_for(student, test))
	return attempt_row(doc.name)


# ---------------------------------------------------------------------------
# deadline: lazily, on every request, and by the scheduler once a minute
# ---------------------------------------------------------------------------
def lazy_finalize(attempt: frappe._dict) -> frappe._dict:
	"""If the attempt is still open past its deadline, close it now. Returns the (possibly updated) row."""
	if attempt.status == rules.IN_PROGRESS and rules.is_past_deadline(clock.now(), get_datetime(attempt.deadline)):
		auto_submit(attempt.name)
		return attempt_row(attempt.name)
	return attempt


def auto_submit(attempt_name: str) -> None:
	"""Close an attempt whose deadline passed. Idempotent; the submit time is the deadline, not 'now'."""
	owner = frappe.db.get_value("Lab Test Attempt", attempt_name, ["status", "deadline"], for_update=True, as_dict=True)
	if not owner or owner.status != rules.IN_PROGRESS:
		return
	_close(attempt_name, rules.AUTO_SUBMITTED, get_datetime(owner.deadline), auto=True)


def submit(attempt: frappe._dict) -> frappe._dict:
	"""The student presses Submit. Past the deadline it counts as auto-submitted at the deadline."""
	locked = frappe.db.get_value("Lab Test Attempt", attempt.name, ["status", "deadline"], for_update=True, as_dict=True)
	if locked.status != rules.IN_PROGRESS:
		return attempt_row(attempt.name)
	now = clock.now()
	deadline = get_datetime(locked.deadline)
	if rules.is_past_deadline(now, deadline):
		_close(attempt.name, rules.AUTO_SUBMITTED, deadline, auto=True)
	else:
		_close(attempt.name, rules.SUBMITTED, now, auto=False)
	return attempt_row(attempt.name)


def _close(attempt_name: str, status: str, submitted_at, auto: bool) -> None:
	frappe.db.set_value(
		"Lab Test Attempt",
		attempt_name,
		{"status": status, "submitted_at": submitted_at, "auto_submitted": 1 if auto else 0},
		update_modified=False,
	)
	finish_submission(attempt_name)


# ---------------------------------------------------------------------------
# saving answers
# ---------------------------------------------------------------------------
def _save_limit() -> int:
	return int((frappe.conf.get("codelab_answer_save_limit") or DEFAULT_ANSWER_SAVE_LIMIT))


def check_save_rate(user: str) -> None:
	"""At most `limit` saves per user in a 10 second window (fails open if the cache is down)."""
	try:
		cache = frappe.cache()
		key = cache.make_key(f"codelab:answer-save:{user}:{int(clock.now().timestamp() // 10)}")
		count = cache.incr(key)
		if count == 1:
			cache.expire(key, 30)
		if count > _save_limit():
			frappe.throw(_("Saving too fast. Please wait a moment."), frappe.TooManyRequestsError)
	except frappe.TooManyRequestsError:
		raise
	except Exception:
		frappe.log_error(title="codelab: answer save rate limiter failed")


def clean_answer(item: frappe._dict, answer) -> str:
	"""The answer text to store, or InvalidAttempt. MCQ answers are the option position as text."""
	if answer is None:
		answer = ""
	if not isinstance(answer, str):
		raise InvalidAttempt(_("The answer must be text."))
	if len(answer) > MAX_CODE_CHARS:
		raise InvalidAttempt(_("The answer is too long (the limit is {0} characters).").format(MAX_CODE_CHARS))
	if item.item_type == rules.ITEM_MCQ:
		if answer == "":
			return ""
		options = loads(item.options, [])
		if not answer.isdigit() or int(answer) >= len(options):
			raise InvalidAttempt(_("That is not one of the options."))
		return str(int(answer))
	return answer


def save_answer(student: str, attempt_name, item_name, answer) -> dict:
	"""Autosave one answer. Rejected after the deadline, for finished attempts, and for items of other tests."""
	attempt = own_attempt(student, attempt_name, for_update=True)
	attempt = lazy_finalize(attempt)
	if attempt.status != rules.IN_PROGRESS:
		raise DeadlinePassed(_("This test has ended; your answers can no longer be changed."))
	now = clock.now()
	if rules.is_past_deadline(now, get_datetime(attempt.deadline)):
		auto_submit(attempt.name)
		raise DeadlinePassed(_("Time is up; your answers can no longer be changed."))

	item = next((i for i in items_of(attempt.test) if i.name == item_name), None) if isinstance(item_name, str) else None
	if not item:
		not_found(_("Item"), str(item_name))
	text = clean_answer(item, answer)
	if item.item_type == rules.ITEM_CODE:
		check_web_answer(item, text)
		check_activity_answer(item, text)

	row = frappe.db.get_value(
		"Lab Test Answer",
		{"parent": attempt.name, "parenttype": "Lab Test Attempt", "parentfield": "answers", "item": item.name},
		"name",
	)
	if row:
		frappe.db.set_value("Lab Test Answer", row, {"answer": text, "saved_on": now}, update_modified=False)
	else:
		frappe.get_doc(
			{
				"doctype": "Lab Test Answer",
				"parent": attempt.name,
				"parenttype": "Lab Test Attempt",
				"parentfield": "answers",
				"idx": frappe.db.count("Lab Test Answer", {"parent": attempt.name, "parenttype": "Lab Test Attempt"}) + 1,
				"item": item.name,
				"answer": text,
				"saved_on": now,
				"marking_status": "Not marked",
			}
		).insert(ignore_permissions=True)
	return {"saved": True, "saved_on": clock.iso(now), **clock.server_time()}


def check_web_answer(item: frappe._dict, text: str) -> None:
	"""HTML/CSS answers are JSON text {html, css, js}; refuse anything else instead of storing junk."""
	if not text or frappe.db.get_value("Lab Lesson", item.lesson, "runtime") != "web":
		return
	try:
		value = json.loads(text)
	except ValueError:
		value = None
	if not isinstance(value, dict) or not all(isinstance(v, str) for v in value.values()):
		raise InvalidAttempt(_("The answer is not in the expected format."))


def task_type_of(item) -> str | None:
	"""The type of the lesson task a code item points at ("code", or an activity type)."""
	if not item.lesson or not item.task_id:
		return None
	return frappe.db.get_value(
		"Lab Task", {"parent": item.lesson, "parenttype": "Lab Lesson", "parentfield": "tasks", "task_id": item.task_id}, "task_type"
	)


def check_activity_answer(item: frappe._dict, text: str) -> None:
	"""An activity answer is JSON text holding an object (see the README, "Task types"); refuse anything else."""
	if not text or not is_activity(task_type_of(item)):
		return
	if len(text) > MAX_ACTIVITY_ANSWER_CHARS:
		raise InvalidAttempt(_("The answer is too long (the limit is {0} characters).").format(MAX_ACTIVITY_ANSWER_CHARS))
	try:
		value = json.loads(text)
	except ValueError:
		value = None
	if not isinstance(value, dict):
		raise InvalidAttempt(_("The answer is not in the expected format."))


def record_focus_lost(student: str, attempt_name) -> dict:
	attempt = own_attempt(student, attempt_name, for_update=True)
	attempt = lazy_finalize(attempt)
	if attempt.status == rules.IN_PROGRESS:
		count = min(1000, (attempt.focus_lost_count or 0) + 1)
		frappe.db.set_value("Lab Test Attempt", attempt.name, "focus_lost_count", count, update_modified=False)
		return {"focus_lost_count": count}
	return {"focus_lost_count": attempt.focus_lost_count or 0}


# ---------------------------------------------------------------------------
# after submit: score what can be scored on the spot, hand code to the marker
# ---------------------------------------------------------------------------
def answers_of(attempt_name: str) -> list[frappe._dict]:
	"""The attempt's answers. Float columns cannot be NULL in the database, so a score only exists when
	`marking_status` is "Marked"; until then final_score and auto_score read as None."""
	rows = frappe.get_all(
		"Lab Test Answer",
		filters={"parent": attempt_name, "parenttype": "Lab Test Attempt", "parentfield": "answers"},
		fields=[
			"name", "item", "answer", "saved_on", "marking_status", "auto_score", "auto_details", "final_score",
			"overridden", "teacher_comment", "marked_by", "idx",
		],
		order_by="idx asc",
	)  # fmt: skip
	for row in rows:
		if row.marking_status != "Marked":
			row.final_score = None
			row.auto_score = None
	return rows


def finish_submission(attempt_name: str) -> None:
	"""Every item gets an answer row; multiple choice and blank code are scored here; the rest waits for the marker."""
	attempt = attempt_row(attempt_name)
	test = test_row(attempt.test)
	have = {a.item: a for a in answers_of(attempt_name)}
	needs_marker = False

	for item in items_of(attempt.test):
		answer = have.get(item.name)
		if not answer:
			doc = frappe.get_doc(
				{
					"doctype": "Lab Test Answer",
					"parent": attempt_name,
					"parenttype": "Lab Test Attempt",
					"parentfield": "answers",
					"idx": len(have) + 1,
					"item": item.name,
					"answer": "",
					"marking_status": "Not marked",
				}
			).insert(ignore_permissions=True)
			answer = frappe._dict(name=doc.name, answer="", overridden=0, final_score=None)
			have[item.name] = answer
		if answer.get("overridden"):
			continue  # a teacher already decided this one

		if item.item_type == rules.ITEM_MCQ:
			chosen = answer.answer
			score = rules.mcq_score(chosen, item.correct_option, item.marks) if chosen not in (None, "") else 0.0
			details = {"correct": bool(score)}
			set_auto_result(answer.name, score, details)
		elif not (answer.answer or "").strip():
			set_auto_result(answer.name, 0.0, {"tests_passed": 0, "tests_total": 0, "tests": [], "note": "No answer"})
		else:
			needs_marker = True

	recompute_totals(attempt_name)
	if needs_marker:
		frappe.db.set_value("Lab Test Attempt", attempt_name, "status", rules.MARKING, update_modified=False)
		from codelab.assess import marking

		marking.request_marking(attempt_name)
	release_if_due(attempt_name, test)


def set_auto_result(answer_name: str, score: float, details: dict) -> None:
	values = {
		"auto_score": score,
		"auto_details": json.dumps(details, ensure_ascii=False),
		"marking_status": "Marked",
	}
	# The teacher's override (if any) is the final score; otherwise the automatic score is.
	if not frappe.db.get_value("Lab Test Answer", answer_name, "overridden"):
		values["final_score"] = score
	frappe.db.set_value("Lab Test Answer", answer_name, values, update_modified=False)


def recompute_totals(attempt_name: str) -> frappe._dict:
	"""Total, percentage and status from the answers' final scores. Marked only when every answer has one."""
	attempt = attempt_row(attempt_name)
	test = test_row(attempt.test)
	items = {i.name: i for i in items_of(attempt.test)}
	answers = answers_of(attempt_name)
	total = 0.0
	scored = {a.item for a in answers if a.final_score is not None}
	complete = bool(items) and all(name in scored for name in items)
	for a in answers:
		if a.item in items and a.final_score is not None:
			total += rules.clamp_score(a.final_score, items[a.item].marks)
	max_score = float(test.total_marks or 0)
	values = {"total_score": round(total, 2), "max_score": max_score, "percentage": rules.percentage(total, max_score)}
	if attempt.status in (rules.MARKING, rules.MARKED, rules.SUBMITTED, rules.AUTO_SUBMITTED):
		if complete:
			values.update(status=rules.MARKED, marked_on=clock.now())
		elif attempt.status == rules.MARKED:
			values["status"] = rules.MARKING  # an answer lost its score (re-marking)
	frappe.db.set_value("Lab Test Attempt", attempt_name, values, update_modified=False)
	if values.get("status") == rules.MARKED or attempt.status == rules.MARKED:
		from codelab.certificates.service import after_attempt_scored

		after_attempt_scored(attempt_name)  # a Draft certificate for a course whose final test this is (never breaks marking)
	return attempt_row(attempt_name)


def release_if_due(attempt_name: str, test=None) -> None:
	attempt = attempt_row(attempt_name)
	test = test or test_row(attempt.test)
	if not attempt.released and rules.should_release(test.results_release, status_of(test), attempt.status, False):
		frappe.db.set_value("Lab Test Attempt", attempt_name, "released", 1, update_modified=False)
