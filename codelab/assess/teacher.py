"""Whitelisted API for teachers: create, publish and run tests, see results, override scores, release.

A teacher reaches only their own tests (and tests of their own classes' students); an admin reaches all.
Someone else's test or attempt answers 404, the same as a missing one.
"""

import csv
import io
import json

import frappe
from frappe import _
from frappe.utils import get_datetime

from codelab.assess import clock, rules, service
from codelab.constants import MAX_TEST_TITLE_CHARS
from codelab.exceptions import InvalidAttempt
from codelab.guards import require_teacher, text_arg
from codelab.institutes import can_access_class, handle_for, handles_for
from codelab.lessons import decode_solution, loads, task_view_fields
from codelab.permissions import can_access_test, is_admin, test_scope_where
from codelab.translations_util import pick

TEST_FIELDS = (
	"title", "instructions", "course", "start_datetime", "end_datetime", "duration_minutes", "allow_hints",
	"allow_check_during_test", "results_release", "pass_percentage",
)  # fmt: skip
ITEM_FIELDS = ("item_type", "marks", "lesson", "task_id", "question", "options", "correct_option", "explanation")


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _data(value) -> dict:
	if isinstance(value, str):
		try:
			value = frappe.parse_json(value)
		except ValueError:
			raise InvalidAttempt(_("The test details are not valid."))
	if not isinstance(value, dict):
		raise InvalidAttempt(_("The test details are not valid."))
	return value


def own_test(user: str, name):
	"""The test document, if it is this teacher's (any test for an admin). Otherwise a 404."""
	name = text_arg(name, "test", 140)
	if not can_access_test(user, name):
		service.not_found(_("Test"), name)
	return frappe.get_doc("Lab Test", name)


def own_attempt_for_teacher(user: str, attempt):
	attempt = text_arg(attempt, "attempt", 140)
	test = frappe.db.get_value("Lab Test Attempt", attempt, "test")
	if not test:
		service.not_found(_("Attempt"), attempt)
	own_test(user, test)
	return service.attempt_row(attempt)


def _apply(doc, data: dict) -> None:
	# The browser sends the opening and closing time as milliseconds since the epoch (no time zone to get wrong).
	for ms_key, field in (("start_ms", "start_datetime"), ("end_ms", "end_datetime")):
		if data.get(ms_key) is not None:
			try:
				data[field] = clock.from_ms(data[ms_key])
			except (ValueError, OverflowError, OSError):
				raise InvalidAttempt(_("The date is not valid."))
	for key in TEST_FIELDS:
		if key in data:
			value = data[key]
			if key in ("allow_hints", "allow_check_during_test"):
				value = 1 if value in (1, True, "1", "true", "True") else 0
			doc.set(key, value if value != "" else None)
	if len((doc.title or "")) > MAX_TEST_TITLE_CHARS:
		raise InvalidAttempt(_("The title is too long."))
	if "classes" in data:
		classes = data["classes"]
		if not isinstance(classes, list) or not all(isinstance(c, str) for c in classes):
			raise InvalidAttempt(_("Choose classes from the list."))
		doc.set("classes", [{"lab_class": c} for c in dict.fromkeys(classes)])
	if "items" in data:
		items = data["items"]
		if not isinstance(items, list) or not all(isinstance(i, dict) for i in items):
			raise InvalidAttempt(_("The items are not valid."))
		rows = []
		for i in items:
			row = {k: i.get(k) for k in ITEM_FIELDS if k in i}
			if isinstance(row.get("options"), list):
				row["options"] = json.dumps(row["options"], ensure_ascii=False)
			rows.append(row)
		doc.set("items", rows)


def _save(doc):
	try:
		doc.save(ignore_permissions=True)
	except frappe.ValidationError:
		raise
	return doc


def _class_titles(names) -> dict:
	names = list(set(names))
	if not names:
		return {}
	return dict(frappe.get_all("Lab Class", filters={"name": ["in", names]}, fields=["name", "title"], as_list=True))


def _people(users) -> dict:
	users = list(set(users))
	if not users:
		return {}
	return {u.name: u for u in frappe.get_all("User", filters={"name": ["in", users]}, fields=["name", "full_name"])}


def _detail(doc, include_answers: bool = True) -> dict:
	"""A teacher's full view of a test (correct answers included: these are the teacher's own tests)."""
	titles = _class_titles(r.lab_class for r in doc.classes)
	items = []
	for item in doc.items:
		entry = {
			"id": item.name,
			"sequence": item.sequence,
			"item_type": item.item_type,
			"marks": item.marks,
			"explanation": item.explanation or "",
		}
		if item.item_type == rules.ITEM_MCQ:
			entry.update(question=item.question, options=loads(item.options, []), correct_option=item.correct_option)
		else:
			entry.update(lesson=item.lesson, task_id=item.task_id, **_task_for_teacher(item.lesson, item.task_id))
		items.append(entry)
	has_attempts = bool(frappe.db.exists("Lab Test Attempt", {"test": doc.name}))
	return {
		"id": doc.name,
		"title": doc.title,
		"teacher": doc.teacher,
		"instructions": doc.instructions or "",
		"course": doc.course,
		"start_datetime": clock.iso(doc.start_datetime),
		"end_datetime": clock.iso(doc.end_datetime),
		"start_ms": clock.to_ms(doc.start_datetime),
		"end_ms": clock.to_ms(doc.end_datetime),
		"duration_minutes": doc.duration_minutes,
		"allow_hints": bool(doc.allow_hints),
		"allow_check_during_test": bool(doc.allow_check_during_test),
		"results_release": doc.results_release,
		"pass_percentage": doc.pass_percentage,
		"is_published": bool(doc.is_published),
		"status": doc.compute_status(),
		"total_marks": doc.total_marks,
		"classes": [{"name": r.lab_class, "title": titles.get(r.lab_class, r.lab_class)} for r in doc.classes],
		"items": items,
		"has_attempts": has_attempts,
		**clock.server_time(),
	}


def _task_for_teacher(lesson: str, task_id: str) -> dict:
	task = frappe.db.get_value(
		"Lab Task",
		{"parent": lesson, "parenttype": "Lab Lesson", "task_id": task_id},
		["instruction", "solution", "example", "tests", "task_type"],
		as_dict=True,
	)
	meta = frappe.db.get_value("Lab Lesson", lesson, ["title", "runtime"], as_dict=True)
	if not task or not meta:
		return {"lesson_title": lesson, "runtime": None, "instruction": "", "solution": ""}
	return {
		"lesson_title": meta.title,
		"runtime": meta.runtime,
		"instruction": task.instruction,
		"example": task.example or "",
		"solution": decode_solution(meta.runtime, task.task_type, task.solution),
		"test_count": len(loads(task.tests, [])),
		**task_view_fields(lesson, task_id),
	}


# ---------------------------------------------------------------------------
# create, edit, publish
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True, methods=["POST"])
def create_test(data):
	"""A new Draft test owned by the current teacher. `data`: title, schedule, rules, classes (names), items."""
	user = require_teacher()
	data = _data(data)
	doc = frappe.new_doc("Lab Test")
	doc.teacher = user
	doc.is_published = 0
	_apply(doc, data)
	doc.insert(ignore_permissions=True)
	return _detail(doc)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def update_test(test, data):
	"""Change a test. Once students have started, items, marks and duration are locked (the server refuses)."""
	user = require_teacher()
	doc = own_test(user, test)
	data = _data(data)
	_apply(doc, data)
	_save(doc)
	return _detail(doc)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def publish_test(test):
	"""Make a test visible to its classes. Needs a title, a schedule that has not ended, items and classes."""
	user = require_teacher()
	doc = own_test(user, test)
	if get_datetime(doc.end_datetime) <= clock.now():
		raise InvalidAttempt(_("The closing time has already passed. Change the schedule first."))
	doc.is_published = 1
	_save(doc)
	return _detail(doc)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def unpublish_test(test):
	"""Back to Draft. Refused once any student has started."""
	user = require_teacher()
	doc = own_test(user, test)
	doc.is_published = 0
	_save(doc)
	return _detail(doc)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def duplicate_test(test):
	"""A Draft copy (same items and rules, only classes the current teacher teaches)."""
	user = require_teacher()
	source = own_test(user, test)
	copy = frappe.new_doc("Lab Test")
	copy.teacher = user
	copy.is_published = 0
	for key in TEST_FIELDS:
		copy.set(key, source.get(key))
	copy.title = f"{source.title} (copy)"[:MAX_TEST_TITLE_CHARS]
	allowed = [r.lab_class for r in source.classes if is_admin(user) or can_access_class(user, r.lab_class)]
	copy.set("classes", [{"lab_class": c} for c in allowed])
	copy.set("items", [{k: i.get(k) for k in ITEM_FIELDS} for i in source.items])
	copy.insert(ignore_permissions=True)
	return _detail(copy)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def close_test(test):
	"""Close an open test now: the window ends, and attempts still in progress are submitted."""
	user = require_teacher()
	doc = own_test(user, test)
	if doc.compute_status() != rules.OPEN:
		raise InvalidAttempt(_("Only a test that is open can be closed."))
	now = clock.now()
	doc.end_datetime = now
	_save(doc)
	for attempt in frappe.get_all("Lab Test Attempt", filters={"test": doc.name, "status": rules.IN_PROGRESS}, pluck="name"):
		frappe.db.set_value("Lab Test Attempt", attempt, "deadline", now, update_modified=False)
		service.auto_submit(attempt)
	return _detail(frappe.get_doc("Lab Test", doc.name))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def delete_test(test):
	"""Delete a Draft that no student has started."""
	user = require_teacher()
	doc = own_test(user, test)
	if doc.is_published or frappe.db.exists("Lab Test Attempt", {"test": doc.name}):
		raise InvalidAttempt(_("Only an unpublished test without attempts can be deleted."))
	frappe.delete_doc("Lab Test", doc.name, ignore_permissions=True)
	return {"deleted": doc.name}


@frappe.whitelist(allow_guest=True)
def get_test(test):
	"""One test in full, for the builder and the preview."""
	user = require_teacher()
	return _detail(own_test(user, test))


@frappe.whitelist(allow_guest=True)
def list_tests(class_name=None, status=None):
	"""The teacher's tests (all tests for an admin) with counts. Filter by class and/or status."""
	user = require_teacher()
	names_in_scope = frappe.db.sql_list(f"select t.name from `tabLab Test` t where {test_scope_where(user, 't')}")
	rows = frappe.get_all(
		"Lab Test",
		filters={"name": ["in", names_in_scope or [""]]},
		fields=["name", "title", "teacher", "course", "is_published", "start_datetime", "end_datetime", "duration_minutes", "total_marks", "results_release", "pass_percentage"],
		order_by="start_datetime desc",
	)  # fmt: skip
	if class_name:
		in_class = set(frappe.get_all("Lab Test Class", filters={"parenttype": "Lab Test", "lab_class": text_arg(class_name, "class_name", 140)}, pluck="parent"))
		rows = [r for r in rows if r.name in in_class]
	names = [r.name for r in rows]
	if not names:
		return []
	classes = {}
	for parent, lab_class in frappe.db.sql(
		"select parent, lab_class from `tabLab Test Class` where parenttype = 'Lab Test' and parent in %s order by idx", (names,)
	):
		classes.setdefault(parent, []).append(lab_class)
	titles = _class_titles(c for cs in classes.values() for c in cs)
	items = dict(frappe.db.sql("select parent, count(*) from `tabLab Test Item` where parenttype = 'Lab Test' and parent in %s group by parent", (names,)))
	counts = {}
	for test, st, released, n in frappe.db.sql(
		"select test, status, released, count(*) from `tabLab Test Attempt` where test in %s group by test, status, released", (names,)
	):
		c = counts.setdefault(test, {"started": 0, "submitted": 0, "marked": 0, "released": 0})
		c["started"] += n
		if st != rules.IN_PROGRESS:
			c["submitted"] += n
		if st == rules.MARKED:
			c["marked"] += n
		if released:
			c["released"] += n
	now = clock.now()
	out = []
	for r in rows:
		st = service.status_of(r, now)
		if status and st != status:
			continue
		out.append(
			{
				"id": r.name,
				"title": r.title,
				"teacher": r.teacher,
				"status": st,
				"start_datetime": clock.iso(r.start_datetime),
				"end_datetime": clock.iso(r.end_datetime),
				"start_ms": clock.to_ms(r.start_datetime),
				"end_ms": clock.to_ms(r.end_datetime),
				"duration_minutes": r.duration_minutes,
				"total_marks": r.total_marks or 0,
				"results_release": r.results_release,
				"item_count": items.get(r.name, 0),
				"classes": [{"name": c, "title": titles.get(c, c)} for c in classes.get(r.name, [])],
				"counts": counts.get(r.name, {"started": 0, "submitted": 0, "marked": 0, "released": 0}),
			}
		)
	return out


# ---------------------------------------------------------------------------
# results
# ---------------------------------------------------------------------------
def assigned_students(test: str) -> list[str]:
	from codelab.institutes import class_roster

	roster = class_roster(service.test_classes(test))
	return sorted({s for students in roster.values() for s in students})


@frappe.whitelist(allow_guest=True)
def get_test_results(test):
	"""Summary and one row per assigned student (also those who have not started)."""
	user = require_teacher()
	doc = own_test(user, test)
	status = doc.compute_status()
	attempts = {
		a.student: a
		for a in frappe.get_all(
			"Lab Test Attempt",
			filters={"test": doc.name},
			fields=["name", "student", "status", "started_at", "submitted_at", "auto_submitted", "total_score", "max_score", "percentage", "released", "focus_lost_count", "deadline"],
		)
	}  # fmt: skip
	students = sorted(set(assigned_students(doc.name)) | set(attempts))
	people = _people(students)
	handles = handles_for(students)
	rows = []
	marked_percentages = []
	for student in students:
		a = attempts.get(student)
		person = people.get(student)
		name = (person.full_name if person else None) or student
		if not a:
			state = "Missed" if status == rules.CLOSED else "Not started"
			rows.append({"student": handles[student], "full_name": name, "attempt": None, "status": state, "marking_state": None})
			continue
		pct = a.percentage or 0
		if a.status == rules.MARKED:
			marked_percentages.append(pct)
		rows.append(
			{
				"student": handles[student],
				"full_name": name,
				"attempt": a.name,
				"status": a.status,
				"marking_state": a.status,
				"auto_submitted": bool(a.auto_submitted),
				"total_score": a.total_score or 0,
				"max_score": a.max_score or 0,
				"percentage": pct,
				"passed": rules.is_pass(pct, doc.pass_percentage) if a.status == rules.MARKED else None,
				"started_at": clock.iso(a.started_at),
				"submitted_at": clock.iso(a.submitted_at),
				"time_taken_seconds": rules.seconds_between(a.started_at and get_datetime(a.started_at), a.submitted_at and get_datetime(a.submitted_at)),
				"focus_lost_count": a.focus_lost_count or 0,
				"released": bool(a.released),
			}
		)
	rows.sort(key=lambda r: r["full_name"].lower())
	started = [r for r in rows if r.get("attempt")]
	return {
		"test": {"id": doc.name, "title": doc.title, "status": status, "pass_percentage": doc.pass_percentage, "total_marks": doc.total_marks, "results_release": doc.results_release, "end_datetime": clock.iso(doc.end_datetime)},
		"summary": {
			**rules.summarise(marked_percentages, doc.pass_percentage),
			"assigned": len(students),
			"started": len(started),
			"submitted": sum(1 for r in started if r["status"] != rules.IN_PROGRESS),
			"marked": len(marked_percentages),
			"released": sum(1 for r in started if r["released"]),
		},
		"students": rows,
	}


def _answer_entry(item, answer, test_doc) -> dict:
	entry = {
		"answer_id": answer.name if answer else None,
		"item": item.name,
		"sequence": item.sequence,
		"item_type": item.item_type,
		"marks": item.marks,
		"answer": (answer.answer if answer else "") or "",
		"marking_status": answer.marking_status if answer else None,
		"auto_score": answer.auto_score if answer else None,
		"auto_details": json.loads(answer.auto_details) if answer and answer.auto_details else None,
		"final_score": answer.final_score if answer else None,
		"overridden": bool(answer.overridden) if answer else False,
		"teacher_comment": (answer.teacher_comment if answer else None) or "",
		"marked_by": answer.marked_by if answer else None,
	}
	if item.item_type == rules.ITEM_MCQ:
		entry.update(question=item.question, options=loads(item.options, []), correct_option=item.correct_option, explanation=item.explanation or "")
	else:
		entry.update(lesson=item.lesson, task_id=item.task_id, **_task_for_teacher(item.lesson, item.task_id))
	return entry


@frappe.whitelist(allow_guest=True)
def get_attempt_detail(attempt):
	"""One student's attempt in full: each answer, the automatic marking details, the scores and the audit trail."""
	user = require_teacher()
	row = own_attempt_for_teacher(user, attempt)
	test_doc = frappe.get_doc("Lab Test", row.test)
	answers = {a.item: a for a in service.answers_of(row.name)}
	person = frappe.db.get_value("User", row.student, "full_name") or row.student
	changes = frappe.get_all(
		"Lab Test Score Change",
		filters={"parent": row.name, "parenttype": "Lab Test Attempt"},
		fields=["answer", "item", "old_score", "new_score", "changed_by", "changed_on", "comment"],
		order_by="changed_on asc, idx asc",
	)
	return {
		"attempt": row.name,
		"test": {"id": test_doc.name, "title": test_doc.title, "pass_percentage": test_doc.pass_percentage},
		"student": handle_for(row.student),
		"full_name": person,
		"status": row.status,
		"auto_submitted": bool(row.auto_submitted),
		"started_at": clock.iso(row.started_at),
		"submitted_at": clock.iso(row.submitted_at),
		"total_score": row.total_score or 0,
		"max_score": row.max_score or 0,
		"percentage": row.percentage or 0,
		"released": bool(row.released),
		"focus_lost_count": row.focus_lost_count or 0,
		"teacher_comment": row.teacher_comment or "",
		"marking_error": row.marking_error or "",
		"answers": [_answer_entry(item, answers.get(item.name), test_doc) for item in test_doc.items],
		"score_changes": [{**c, "changed_on": clock.iso(c.changed_on)} for c in changes],
	}


def _score(value, maximum: float) -> float:
	if isinstance(value, bool):
		raise InvalidAttempt(_("The score must be a number."))
	try:
		score = float(value)
	except (TypeError, ValueError):
		raise InvalidAttempt(_("The score must be a number."))
	if score != score or not 0 <= score <= float(maximum):
		raise InvalidAttempt(_("The score must be between 0 and {0}.").format(maximum))
	return round(score, 2)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def override_score(answer, score, comment=None):
	"""The teacher decides this answer's score. It always wins over the automatic score, and the change is logged."""
	user = require_teacher()
	answer = text_arg(answer, "answer", 140)
	parent = frappe.db.get_value("Lab Test Answer", {"name": answer, "parenttype": "Lab Test Attempt"}, "parent")
	if not parent:
		service.not_found(_("Answer"), answer)
	attempt = own_attempt_for_teacher(user, parent)
	if attempt.status == rules.IN_PROGRESS:
		raise InvalidAttempt(_("The student is still taking this test."))
	row = frappe.db.get_value("Lab Test Answer", answer, ["item", "final_score"], as_dict=True)
	item = next(i for i in service.items_of(attempt.test) if i.name == row.item)
	new = _score(score, item.marks)
	if comment is not None and not isinstance(comment, str):
		raise InvalidAttempt(_("The comment must be text."))
	now = clock.now()
	frappe.db.set_value(
		"Lab Test Answer",
		answer,
		{
			"final_score": new,
			"overridden": 1,
			"marked_by": user,
			"teacher_comment": (comment or "").strip()[:2000],
			"marking_status": "Marked",
		},
		update_modified=False,
	)
	frappe.get_doc(
		{
			"doctype": "Lab Test Score Change",
			"parent": attempt.name,
			"parenttype": "Lab Test Attempt",
			"parentfield": "score_changes",
			"idx": frappe.db.count("Lab Test Score Change", {"parent": attempt.name}) + 1,
			"answer": answer,
			"item": row.item,
			"old_score": row.final_score,
			"new_score": new,
			"changed_by": user,
			"changed_on": now,
			"comment": (comment or "").strip()[:500],
		}
	).insert(ignore_permissions=True)
	updated = service.recompute_totals(attempt.name)
	service.release_if_due(attempt.name)
	return {"answer": answer, "final_score": new, "total_score": updated.total_score, "percentage": updated.percentage, "status": updated.status}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def set_attempt_comment(attempt, comment=""):
	"""The teacher's overall comment on a student's attempt (shown on the result page)."""
	user = require_teacher()
	row = own_attempt_for_teacher(user, attempt)
	if not isinstance(comment, str):
		raise InvalidAttempt(_("The comment must be text."))
	frappe.db.set_value("Lab Test Attempt", row.name, "teacher_comment", comment.strip()[:2000], update_modified=False)
	return {"attempt": row.name, "teacher_comment": comment.strip()[:2000]}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def release_results(test, attempt=None):
	"""Let students see their results: every finished attempt of the test, or just one."""
	user = require_teacher()
	doc = own_test(user, test)
	filters = {"test": doc.name, "status": ["in", list(rules.FINISHED)]}
	if attempt:
		row = own_attempt_for_teacher(user, attempt)
		if row.test != doc.name:
			service.not_found(_("Attempt"), str(attempt))
		filters["name"] = row.name
	names = frappe.get_all("Lab Test Attempt", filters=filters, pluck="name")
	for name in names:
		frappe.db.set_value("Lab Test Attempt", name, "released", 1, update_modified=False)
	return {"released": len(names)}


@frappe.whitelist(allow_guest=True)
def export_results_csv(test):
	"""The results as CSV text (spreadsheet formulas in names or comments are neutralised)."""
	user = require_teacher()
	doc = own_test(user, test)
	results = get_test_results(doc.name)
	items = list(doc.items)
	out = io.StringIO()
	writer = csv.writer(out)
	writer.writerow(
		["Student", "Username", "Status", "Score", "Out of", "Percentage", "Result", "Submitted", "Minutes taken", "Focus lost", "Released"]
		+ [f"Item {i.sequence} ({i.marks})" for i in items]
	)
	for r in results["students"]:
		per_item = {}
		if r.get("attempt"):
			answers = {a.item: a for a in service.answers_of(r["attempt"])}
			per_item = {i.name: (answers[i.name].final_score if i.name in answers else None) for i in items}
		taken = r.get("time_taken_seconds")
		writer.writerow(
			[
				rules.csv_safe(r["full_name"]),
				rules.csv_safe(r["student"]),
				r["status"],
				r.get("total_score", ""),
				r.get("max_score", ""),
				r.get("percentage", ""),
				"" if r.get("passed") is None else ("Pass" if r["passed"] else "Fail"),
				r.get("submitted_at") or "",
				"" if taken is None else round(taken / 60, 1),
				r.get("focus_lost_count", ""),
				"" if not r.get("attempt") else ("Yes" if r["released"] else "No"),
			]
			+ [("" if per_item.get(i.name) is None else per_item[i.name]) for i in items]
		)
	return {"filename": f"{doc.name}-results.csv", "content": out.getvalue()}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def retry_marking(test, attempt=None):
	"""Try the automatic marking again for attempts still in "Marking" (all of the test's, or one)."""
	from codelab.assess import marking

	user = require_teacher()
	doc = own_test(user, test)
	filters = {"test": doc.name, "status": rules.MARKING}
	if attempt:
		row = own_attempt_for_teacher(user, attempt)
		if row.test != doc.name:
			service.not_found(_("Attempt"), str(attempt))
		filters["name"] = row.name
	names = frappe.get_all("Lab Test Attempt", filters=filters, pluck="name")
	return {"queued": marking.reset_for_retry(names), "marker_configured": marking.configured()}


@frappe.whitelist(allow_guest=True)
def preview_test(test):
	"""The test exactly as a student will get it (no answers, no solutions), for "preview as a student". Stores nothing."""
	from codelab.assess.student import build_items

	user = require_teacher()
	doc = own_test(user, test)
	return {
		"attempt": None,
		"test": doc.name,
		"title": doc.title,
		"status": "In progress",
		"finished": False,
		"preview": True,
		"instructions": doc.instructions or "",
		"allow_hints": bool(doc.allow_hints),
		"allow_check": bool(doc.allow_check_during_test),
		"duration_minutes": doc.duration_minutes,
		"items": build_items(doc.name, bool(doc.allow_hints), bool(doc.allow_check_during_test)),
		"answers": {},
		**clock.server_time(),
	}


@frappe.whitelist(allow_guest=True)
def browse_course_tasks(course=None):
	"""Published courses with their lessons and tasks, with each task's instruction AND solution, for the test builder."""
	require_teacher()
	filters = {"is_published": 1}
	if course:
		filters["name"] = text_arg(course, "course", 140)
	courses = frappe.get_all("Lab Course", filters=filters, fields=["name", "title", "icon", "accent_color", "translations", "learning_path", "path_level"], order_by="sequence asc, title asc")
	out = []
	for c in courses:
		lessons = frappe.get_all(
			"Lab Lesson",
			filters={"course": c.name, "is_published": 1},
			fields=["name", "title", "runtime", "translations"],
			order_by="sequence_in_course asc, sequence asc",
		)
		entries = []
		for lesson in lessons:
			tasks = frappe.get_all(
				"Lab Task",
				filters={"parent": lesson.name, "parenttype": "Lab Lesson"},
				fields=["task_id", "sequence", "instruction", "solution", "example", "tests", "task_type"],
				order_by="sequence asc, idx asc",
			)
			entries.append(
				{
					"id": lesson.name,
					"title": pick(lesson.translations, "title", lesson.title),
					"runtime": lesson.runtime,
					"tasks": [
						{
							"task_id": t.task_id,
							"sequence": t.sequence,
							"instruction": t.instruction,
							"example": t.example or "",
							"task_type": t.task_type or "code",
							**task_view_fields(lesson.name, t.task_id),
							"solution": decode_solution(lesson.runtime, t.task_type, t.solution),
							"test_count": len(loads(t.tests, [])),
						}
						for t in tasks
					],
				}
			)
		out.append({"slug": c.name, "title": pick(c.translations, "title", c.title), "icon": c.icon, "accent_color": c.accent_color, "path": c.learning_path or None, "level": c.path_level or None, "lessons": entries})
	return out
