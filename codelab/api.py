"""Whitelisted API used by the React app. Every method needs a logged-in Code Lab user.

Guests get HTTP 401, logged-in users without a Code Lab role get 403. Lesson tasks are returned
WITHOUT their `solution`; the only way to read one is `reveal_solution`, after an attempt.
"""

import re

import frappe
from frappe import _
from frappe.utils import add_to_date, now_datetime

from codelab.constants import (
	DEFAULT_ATTEMPT_RATE_LIMIT,
	DEFAULT_ATTEMPT_RATE_WINDOW_SECONDS,
	MAX_CODE_CHARS,
	MAX_TIME_SPENT_SECONDS,
)
from codelab.exceptions import InvalidAttempt
from codelab.install import STUDENT_ROLE, TEACHER_ROLE
from codelab.lessons import decode_code, loads, split_skills, sql_replay
from codelab.permissions import ADMIN_ROLE, has_codelab_access, is_admin, is_teacher


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _require_user() -> str:
	user = frappe.session.user
	if user == "Guest":
		frappe.throw(_("Please log in to use Code Lab."), frappe.AuthenticationError)
	if not has_codelab_access(user):
		frappe.throw(_("You do not have access to Code Lab."), frappe.PermissionError)
	return user


def _int(value, name: str) -> int:
	"""A whole number from JSON or a form field. Booleans, floats and text like "1e3" are refused."""
	if isinstance(value, bool):
		raise InvalidAttempt(_("{0} must be a whole number.").format(name))
	if isinstance(value, int):
		return value
	if isinstance(value, str) and re.fullmatch(r"-?\d{1,12}", value.strip()):
		return int(value.strip())
	raise InvalidAttempt(_("{0} must be a whole number.").format(name))


def _text(value, name: str, max_length: int) -> str:
	if not isinstance(value, str) or not value.strip():
		raise InvalidAttempt(_("{0} is required.").format(name))
	if len(value) > max_length:
		raise InvalidAttempt(_("{0} is too long.").format(name))
	return value.strip()


def _published_lesson(lesson_id: str) -> frappe._dict:
	lesson = frappe.db.get_value("Lab Lesson", lesson_id, ["name", "runtime", "is_published"], as_dict=True)
	if not lesson or not lesson.is_published:
		# Same answer for "missing" and "unpublished", so ids of hidden lessons are not revealed.
		frappe.throw(_("Lesson {0} was not found.").format(lesson_id), frappe.DoesNotExistError)
	return lesson


def _task_row(lesson_id: str, task_id: str, fields: list[str]) -> frappe._dict:
	task = frappe.db.get_value(
		"Lab Task",
		{"parent": lesson_id, "parenttype": "Lab Lesson", "parentfield": "tasks", "task_id": task_id},
		fields,
		as_dict=True,
	)
	if not task:
		frappe.throw(_("Task {0} was not found in lesson {1}.").format(task_id, lesson_id), frappe.DoesNotExistError)
	return task


def _rate_limit_settings() -> tuple[int, int]:
	conf = frappe.conf.get("codelab_attempt_rate_limit") or {}
	return (
		int(conf.get("limit", DEFAULT_ATTEMPT_RATE_LIMIT)),
		int(conf.get("seconds", DEFAULT_ATTEMPT_RATE_WINDOW_SECONDS)),
	)


def _check_rate_limit(user: str) -> None:
	"""At most `limit` attempts per user in the last `seconds`. Counted from stored attempts."""
	limit, seconds = _rate_limit_settings()
	since = add_to_date(now_datetime(), seconds=-seconds)
	recent = frappe.db.count("Lab Task Attempt", {"student": user, "attempted_on": (">", since)})
	if recent >= limit:
		frappe.throw(_("Too many attempts. Please wait a moment and try again."), frappe.TooManyRequestsError)


def _progress_dict(row) -> dict:
	return {
		"status": row.status,
		"attempts": row.attempts,
		"best_tests_passed": row.best_tests_passed,
		"first_passed_on": str(row.first_passed_on) if row.first_passed_on else None,
		"hints_used": row.hints_used,
		"solution_viewed": bool(row.solution_viewed),
		"time_spent_seconds": row.time_spent_seconds,
		"last_attempt_on": str(row.last_attempt_on) if row.last_attempt_on else None,
	}


PROGRESS_FIELDS = [
	"lesson", "task_id", "status", "attempts", "best_tests_passed", "first_passed_on",
	"hints_used", "solution_viewed", "time_spent_seconds", "last_attempt_on",
]  # fmt: skip


# ---------------------------------------------------------------------------
# session
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True)
def get_session_info():
	"""Who is logged in, and the CSRF token to send with POST requests."""
	user = _require_user()
	roles = set(frappe.get_roles(user))
	return {
		"user": user,
		"full_name": frappe.db.get_value("User", user, "full_name") or user,
		"roles": sorted(roles & {STUDENT_ROLE, TEACHER_ROLE, ADMIN_ROLE}),
		"csrf_token": frappe.sessions.get_csrf_token(),
	}


# ---------------------------------------------------------------------------
# lessons
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True)
def get_tracks():
	"""Tracks that have at least one published lesson."""
	_require_user()
	counts = dict(
		frappe.db.sql(
			"select track, count(*) from `tabLab Lesson` where is_published = 1 group by track"
		)
	)
	tracks = frappe.get_all(
		"Lab Track", fields=["name", "slug", "title", "sequence", "description"], order_by="sequence asc, title asc"
	)
	return [
		{
			"slug": t.slug,
			"title": t.title,
			"sequence": t.sequence,
			"description": t.description or "",
			"lesson_count": counts[t.name],
		}
		for t in tracks
		if counts.get(t.name)
	]


@frappe.whitelist(allow_guest=True)
def list_lessons(track=None):
	"""Published lessons, in track and lesson order. `track` is a track slug (or title)."""
	_require_user()
	filters = {"is_published": 1}
	if track:
		slug = frappe.db.get_value("Lab Track", {"slug": track}, "name") or frappe.db.get_value(
			"Lab Track", {"title": track}, "name"
		)
		if not slug:
			return []
		filters["track"] = slug

	lessons = frappe.get_all(
		"Lab Lesson",
		filters=filters,
		fields=["name", "track", "title", "grade", "runtime", "sequence", "skills"],
	)
	tracks = {t.name: t for t in frappe.get_all("Lab Track", fields=["name", "title", "sequence"])}
	task_counts = dict(frappe.db.sql("select parent, count(*) from `tabLab Task` where parenttype = 'Lab Lesson' group by parent"))
	lessons.sort(key=lambda row: (tracks[row.track].sequence or 0, row.sequence or 0, row.name))
	return [
		{
			"id": lesson.name,
			"track": tracks[lesson.track].title,
			"track_slug": lesson.track,
			"title": lesson.title,
			"grade": lesson.grade,
			"runtime": lesson.runtime,
			"taskCount": task_counts.get(lesson.name, 0),
			"skills": split_skills(lesson.skills),
		}
		for lesson in lessons
	]


@frappe.whitelist(allow_guest=True)
def get_lesson(lesson_id):
	"""One published lesson in the lesson JSON shape, with tests but WITHOUT task solutions.

	SQL lessons replay earlier tasks' solutions before checking a task, so for SQL tasks that
	change data and that this user has already completed, `replay` carries that statement.
	"""
	user = _require_user()
	lesson_id = _text(lesson_id, "lesson_id", 140)
	_published_lesson(lesson_id)
	lesson = frappe.db.get_value(
		"Lab Lesson",
		lesson_id,
		["name", "track", "title", "grade", "runtime", "database", "story", "starter", "skills"],
		as_dict=True,
	)
	runtime = lesson.runtime
	rows = frappe.get_all(
		"Lab Task",
		filters={"parent": lesson_id, "parenttype": "Lab Lesson", "parentfield": "tasks"},
		fields=["name", "task_id", "sequence", "instruction", "example", "hints", "starter", "tests", "skills"],
		order_by="sequence asc, idx asc",
	)

	completed = set()
	if runtime == "sql":
		completed = set(
			frappe.get_all(
				"Lab Task Progress",
				filters={"student": user, "lesson": lesson_id, "status": "Completed"},
				pluck="task_id",
			)
		)

	tasks = []
	for row in rows:
		task = {
			"id": row.task_id,
			"instruction": row.instruction,
			"hints": loads(row.hints, []),
			"tests": loads(row.tests, []),
		}
		if row.example:
			task["example"] = row.example
		if row.starter:
			task["starter"] = row.starter
		if row.skills:
			task["skills"] = split_skills(row.skills)
		if row.task_id in completed:
			replay = sql_replay(frappe.db.get_value("Lab Task", row.name, "solution"))
			if replay:
				task["replay"] = replay
		tasks.append(task)

	out = {
		"id": lesson.name,
		"track": frappe.db.get_value("Lab Track", lesson.track, "title"),
		"runtime": runtime,
		"title": lesson.title,
		"grade": lesson.grade,
		"story": lesson.story or "",
		"starter": decode_code(runtime, lesson.starter),
		"tasks": tasks,
	}
	if runtime == "sql":
		out["database"] = lesson.database
	if lesson.skills:
		out["skills"] = split_skills(lesson.skills)
	return out


# ---------------------------------------------------------------------------
# progress
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True)
def get_my_progress():
	"""The current user's progress: {lesson_id: {status, completed_tasks, total_tasks, tasks: {task_id: {...}}}}."""
	user = _require_user()
	rows = frappe.get_all("Lab Task Progress", filters={"student": user}, fields=PROGRESS_FIELDS)
	if not rows:
		return {}

	lesson_ids = {r.lesson for r in rows}
	published = set(frappe.get_all("Lab Lesson", filters={"name": ["in", list(lesson_ids)], "is_published": 1}, pluck="name"))
	totals = dict(
		frappe.db.sql(
			"select parent, count(*) from `tabLab Task` where parenttype = 'Lab Lesson' and parent in %s group by parent",
			(list(published) or [""],),
		)
	)
	out = {}
	for row in rows:
		if row.lesson not in published:
			continue
		lesson = out.setdefault(row.lesson, {"tasks": {}, "total_tasks": totals.get(row.lesson, 0), "completed_tasks": 0})
		lesson["tasks"][row.task_id] = _progress_dict(row)
		if row.status == "Completed":
			lesson["completed_tasks"] += 1
	for lesson in out.values():
		if lesson["total_tasks"] and lesson["completed_tasks"] >= lesson["total_tasks"]:
			lesson["status"] = "Completed"
		else:
			lesson["status"] = "In progress"
	return out


@frappe.whitelist(allow_guest=True, methods=["POST"])
def save_attempt(lesson_id, task_id, code, tests_passed, tests_total, hints_used=0, time_spent_seconds=0, client_id=None):
	"""Store one Check result and update the student's progress for that task.

	Whether the attempt passed is worked out here: tests_total > 0 and tests_passed == tests_total.
	`client_id` is an optional random id made by the browser; sending the same one again returns
	the attempt that was already stored, so a retry after a lost response is not counted twice.
	"""
	user = _require_user()

	lesson_id = _text(lesson_id, "lesson_id", 140)
	task_id = _text(task_id, "task_id", 140)
	tests_passed = _int(tests_passed, "tests_passed")
	tests_total = _int(tests_total, "tests_total")
	hints_used = _int(hints_used, "hints_used")
	time_spent_seconds = _int(time_spent_seconds, "time_spent_seconds")
	if not isinstance(code, str):
		raise InvalidAttempt(_("Code must be text."))
	if len(code) > MAX_CODE_CHARS:
		raise InvalidAttempt(_("Code is too long (the limit is {0} characters).").format(MAX_CODE_CHARS))
	if client_id is not None:
		client_id = _text(client_id, "client_id", 64)

	_published_lesson(lesson_id)
	task = _task_row(lesson_id, task_id, ["name", "tests", "hints"])
	actual_total = len(loads(task.tests, []))
	actual_hints = len(loads(task.hints, []))

	if tests_total != actual_total:
		raise InvalidAttempt(_("tests_total does not match this task."))
	if not 0 <= tests_passed <= tests_total:
		raise InvalidAttempt(_("tests_passed must be between 0 and tests_total."))
	if not 0 <= hints_used <= actual_hints:
		raise InvalidAttempt(_("hints_used does not match this task."))
	if not 0 <= time_spent_seconds <= MAX_TIME_SPENT_SECONDS:
		raise InvalidAttempt(_("time_spent_seconds is out of range."))

	if client_id:
		existing = frappe.db.get_value(
			"Lab Task Attempt", {"student": user, "client_id": client_id}, "name"
		)
		if existing:
			return _attempt_result(existing, user, lesson_id, task_id)

	_check_rate_limit(user)

	frappe.db.savepoint("codelab_save_attempt")
	try:
		progress = _lock_progress(user, lesson_id, task_id)
		attempt = frappe.get_doc(
			{
				"doctype": "Lab Task Attempt",
				"student": user,
				"lesson": lesson_id,
				"task_id": task_id,
				"code": code,
				"tests_passed": tests_passed,
				"tests_total": tests_total,
				"hints_used": hints_used,
				"solution_viewed": progress.solution_viewed,
				"time_spent_seconds": time_spent_seconds,
				"client_id": client_id,
			}
		).insert(ignore_permissions=True)

		progress.attempts += 1
		progress.best_tests_passed = max(progress.best_tests_passed or 0, tests_passed)
		progress.hints_used = max(progress.hints_used or 0, hints_used)
		progress.time_spent_seconds = (progress.time_spent_seconds or 0) + time_spent_seconds
		progress.last_attempt_on = attempt.attempted_on
		if attempt.passed:
			progress.status = "Completed"
			progress.first_passed_on = progress.first_passed_on or attempt.attempted_on
		elif progress.status != "Completed":
			progress.status = "In progress"
		progress.save(ignore_permissions=True)
	except Exception:
		frappe.db.rollback(save_point="codelab_save_attempt")
		raise

	return _attempt_result(attempt.name, user, lesson_id, task_id)


def _lock_progress(user: str, lesson_id: str, task_id: str):
	"""The progress row for (user, lesson, task), locked for update. Created on first use."""
	key = {"student": user, "lesson": lesson_id, "task_id": task_id}
	name = frappe.db.get_value("Lab Task Progress", key, "name", for_update=True)
	if not name:
		frappe.db.savepoint("codelab_new_progress")
		try:
			frappe.get_doc({"doctype": "Lab Task Progress", **key, "status": "Not started"}).insert(ignore_permissions=True)
		except (frappe.DuplicateEntryError, frappe.UniqueValidationError):
			# Another request created it first: use theirs.
			frappe.db.rollback(save_point="codelab_new_progress")
		name = frappe.db.get_value("Lab Task Progress", key, "name", for_update=True)
	return frappe.get_doc("Lab Task Progress", name)


def _attempt_result(attempt_name: str, user: str, lesson_id: str, task_id: str) -> dict:
	attempt = frappe.db.get_value("Lab Task Attempt", attempt_name, ["name", "passed", "tests_passed", "tests_total"], as_dict=True)
	progress = frappe.db.get_value(
		"Lab Task Progress", {"student": user, "lesson": lesson_id, "task_id": task_id}, PROGRESS_FIELDS, as_dict=True
	)
	result = {
		"attempt": attempt.name,
		"passed": bool(attempt.passed),
		"tests_passed": attempt.tests_passed,
		"tests_total": attempt.tests_total,
		"progress": _progress_dict(progress),
	}
	if attempt.passed and frappe.db.get_value("Lab Lesson", lesson_id, "runtime") == "sql":
		task = _task_row(lesson_id, task_id, ["solution"])
		replay = sql_replay(task.solution)
		if replay:
			result["replay"] = replay
	return result


@frappe.whitelist(allow_guest=True, methods=["POST"])
def reveal_solution(lesson_id, task_id):
	"""The solution of a task, but only once the user has attempted that task at least once."""
	user = _require_user()
	lesson_id = _text(lesson_id, "lesson_id", 140)
	task_id = _text(task_id, "task_id", 140)

	lesson = _published_lesson(lesson_id)
	task = _task_row(lesson_id, task_id, ["name", "solution"])

	if not frappe.db.exists("Lab Task Attempt", {"student": user, "lesson": lesson_id, "task_id": task_id}):
		frappe.throw(_("Try the task and press Check at least once before looking at the solution."), frappe.PermissionError)

	progress = _lock_progress(user, lesson_id, task_id)
	if not progress.solution_viewed:
		progress.solution_viewed = 1
		progress.save(ignore_permissions=True)
	progress.add_comment("Info", _("Solution viewed by {0}").format(user))
	return {"solution": decode_code(lesson.runtime, task.solution), "solution_viewed": True}


# ---------------------------------------------------------------------------
# classes
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True)
def get_my_classes():
	"""Classes the current teacher teaches (admins see all), with student counts. Read-only."""
	user = _require_user()
	if not (is_teacher(user) or is_admin(user)):
		frappe.throw(_("Only teachers can see classes."), frappe.PermissionError)

	filters = {} if is_admin(user) else {"teacher": user}
	classes = frappe.get_all(
		"Lab Class",
		filters=filters,
		fields=["name", "title", "grade", "academic_year", "teacher"],
		order_by="academic_year desc, grade asc, title asc",
	)
	counts = dict(
		frappe.db.sql(
			"select parent, count(*) from `tabLab Class Student` where parenttype = 'Lab Class' group by parent"
		)
	)
	return [
		{
			"name": c.name,
			"title": c.title,
			"grade": c.grade,
			"academic_year": c.academic_year,
			"teacher": c.teacher,
			"student_count": counts.get(c.name, 0),
		}
		for c in classes
	]


# ---------------------------------------------------------------------------
# admin
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True, methods=["POST"])
def import_lessons():
	"""Admin only. Create/update lessons from the lesson JSON files; see codelab.importer."""
	user = _require_user()
	if not is_admin(user):
		frappe.throw(_("Only an administrator can import lessons."), frappe.PermissionError)
	from codelab.importer import import_lessons as run_import

	return run_import()
