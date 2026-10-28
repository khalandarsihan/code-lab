"""Whitelisted API used by the React app. Every method needs a logged-in Code Lab user.

Guests get HTTP 401, logged-in users without a Code Lab role get 403. Lesson tasks are returned
WITHOUT their `solution`; the only way to read one is `reveal_solution`, after an attempt.
"""

import json
from datetime import timedelta

import frappe
from frappe import _
from frappe.utils import add_to_date, getdate, now_datetime, nowdate

from codelab import institutes, rewards, stats
from codelab.assess.student import student_tests
from codelab.constants import (
	DEFAULT_ATTEMPT_RATE_LIMIT,
	DEFAULT_ATTEMPT_RATE_WINDOW_SECONDS,
	MAX_ACTIVITY_ANSWER_CHARS,
	MAX_CODE_CHARS,
	MAX_TIME_SPENT_SECONDS,
)
from codelab.exceptions import InvalidAttempt
from codelab.guards import int_arg as _int
from codelab.guards import require_user as _require_user
from codelab.guards import text_arg as _text
from codelab.install import CERTIFICATE_MANAGER_ROLE, STUDENT_ROLE, TEACHER_ROLE
from codelab.lessons import (
	decode_code,
	decode_solution,
	list_of,
	loads,
	split_skills,
	sql_replay,
	task_view_fields,
)
from codelab.paths import level_rank
from codelab.permissions import (
	ADMIN_ROLE,
	in_staff_view,
	is_admin,
	student_ids_taught_by,
)
from codelab.rewards_rules import task_stars
from codelab.taskspec import is_activity, public_spec
from codelab.translations_util import has_translation, pick, request_language


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def _published_lesson(lesson_id: str) -> frappe._dict:
	lesson = frappe.db.get_value("Lab Lesson", lesson_id, ["name", "runtime", "is_published", "course"], as_dict=True)
	if not lesson or not lesson.is_published or not institutes.can_open_course(lesson.course, frappe.session.user):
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
		"stars": row.stars or 0,
	}


PROGRESS_FIELDS = [
	"lesson", "task_id", "status", "attempts", "best_tests_passed", "first_passed_on",
	"hints_used", "solution_viewed", "time_spent_seconds", "last_attempt_on", "stars",
]  # fmt: skip


# ---------------------------------------------------------------------------
# session
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True)
def get_session_info():
	"""Who is logged in, and the CSRF token to send with POST requests. (Also for a person who still has a temporary password: the page needs
	the token to change it.)"""
	from codelab.guards import require_user

	user = require_user(allow_pending_password_change=True)
	roles = _context_roles(user)
	return {
		"user": user,
		"full_name": frappe.db.get_value("User", user, "full_name") or user,
		"roles": sorted(roles & {STUDENT_ROLE, TEACHER_ROLE, ADMIN_ROLE}),
		"csrf_token": frappe.sessions.get_csrf_token(),
	}


def _context_roles(user: str) -> set[str]:
	"""The Code Lab role names that apply to the user in the institute they are working in (plus System Manager for the platform admin)."""
	roles = {institutes.ROLE_FOR[r] for r in institutes.active_roles(user)}
	if is_admin(user):
		roles.add(ADMIN_ROLE)
	return roles


def _role_of(user: str) -> str:
	"""The one role the React app treats the user as, in the active institute: admin (the platform admin or an Institute Admin),
	else teacher, else student, else certificate manager."""
	if is_admin(user):
		return "admin"
	here = institutes.active_roles(user)
	if institutes.INSTITUTE_ADMIN in here:
		return "admin"
	if institutes.TEACHER in here:
		return "teacher"
	if institutes.STUDENT in here:
		return "student"
	if institutes.CERTIFICATE_MANAGER in here:
		return "manager"  # someone who only approves certificates: they land on the certificates page
	return "student"


@frappe.whitelist(allow_guest=True)
def get_session():
	"""Who is logged in, for the React app. `role` decides where they land: student, teacher or admin.
	`must_change_password` is true while the password is still the temporary one; the app then shows only the change-password page."""
	from codelab.accounts import must_change_password
	from codelab.guards import require_user

	user = require_user(allow_pending_password_change=True)
	roles = _context_roles(user)
	current = institutes.active_institute(user)
	return {
		"user": user,
		"full_name": frappe.db.get_value("User", user, "full_name") or user,
		"roles": sorted(roles & {STUDENT_ROLE, TEACHER_ROLE, ADMIN_ROLE, CERTIFICATE_MANAGER_ROLE, institutes.INSTITUTE_ADMIN_ROLE}),
		"role": _role_of(user),
		"must_change_password": must_change_password(user),
		"platform_admin": is_admin(user),
		"institute": {"name": current, "title": frappe.db.get_value("Lab Institute", current, "title")} if current else None,
		"institutes": institutes.memberships_summary(user),
		"image": frappe.db.get_value("User", user, "user_image") or None,
		"language": frappe.db.get_value("User", user, "language") or None,
	}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def change_password(old_password, new_password):
	"""Replace the temporary (or any) password. The old one must be right; the new one is at least 10 characters and different."""
	from codelab.accounts import change_own_password
	from codelab.guards import require_user

	user = require_user(allow_pending_password_change=True)
	change_own_password(user, old_password, new_password)
	return {"changed": True}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def switch_institute(institute):
	"""Change the institute the user works in. Checked on the server against the user's active memberships (a platform admin may pick any);
	the answer is the new session, so the app reloads everything from it."""
	user = _require_user()
	institutes.set_active_institute(_text(institute, "institute", 140), user)
	return get_session()


LANGUAGES = ("en", "ar")


@frappe.whitelist(allow_guest=True, methods=["POST"])
def set_language(language):
	"""Remember the current user's language on their Frappe User (so server messages and lesson text follow it)."""
	user = _require_user()
	language = _text(language, "language", 10).lower()
	if language not in LANGUAGES:
		raise InvalidAttempt(_("That language is not available."))
	frappe.db.set_value("User", user, "language", language)
	frappe.local.lang = language
	return {"language": language}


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
		fields=["name", "track", "course", "title", "grade", "runtime", "sequence", "skills", "translations"],
	)
	limit = institutes.course_limit(frappe.session.user)
	if limit is not None:  # a student given only some courses sees only their lessons
		lessons = [lesson for lesson in lessons if lesson.course in limit]
	for lesson in lessons:
		lesson.title = pick(lesson.translations, "title", lesson.title)
	tracks = {t.name: t for t in frappe.get_all("Lab Track", fields=["name", "title", "sequence"])}
	task_counts = dict(frappe.db.sql("select parent, count(*) from `tabLab Task` where parenttype = 'Lab Lesson' group by parent"))
	lessons.sort(key=lambda row: (tracks[row.track].sequence or 0, row.sequence or 0, row.name))
	return [
		{
			"id": lesson.name,
			"track": tracks[lesson.track].title,
			"track_slug": lesson.track,
			"course": lesson.course,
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
	Activities (non-code tasks) come with their type and public spec only; see check_task.

	SQL lessons replay earlier tasks' solutions before checking a task, so for SQL tasks that
	change data and that this user has already completed, `replay` carries that statement.
	"""
	user = _require_user()
	lesson_id = _text(lesson_id, "lesson_id", 140)
	_published_lesson(lesson_id)
	lesson = frappe.db.get_value(
		"Lab Lesson",
		lesson_id,
		["name", "track", "course", "title", "grade", "runtime", "database", "story", "starter", "skills", "translations", "teacher_review_recommended", "support_note", "curriculum_tags", "learning_objectives"],
		as_dict=True,
	)
	runtime = lesson.runtime
	rows = frappe.get_all(
		"Lab Task",
		filters={"parent": lesson_id, "parenttype": "Lab Lesson", "parentfield": "tasks"},
		fields=["name", "task_id", "sequence", "instruction", "example", "hints", "starter", "tests", "skills", "translations", "task_type", "spec"],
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
			"instruction": pick(row.translations, "instruction", row.instruction),
			"hints": pick(row.translations, "hints", loads(row.hints, [])),
			"tests": loads(row.tests, []),
		}
		if is_activity(row.task_type):
			# An activity: its type and the PUBLIC spec. Correct answers, reasons, safe tags and goals are never sent;
			# the answer is checked on the server (check_task).
			task["type"] = row.task_type
			task["spec"] = public_spec(row.task_type, loads(row.spec, {}))
			task["tests"] = []
		if request_language():
			# English-only text is flagged so the app can say so.
			task["translated"] = has_translation(row.translations, "instruction")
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
		"course": lesson.course,
		"runtime": runtime,
		"title": pick(lesson.translations, "title", lesson.title),
		"grade": lesson.grade,
		"story": pick(lesson.translations, "story", lesson.story or ""),
		"starter": decode_code(runtime, lesson.starter),
		"tasks": tasks,
	}
	if runtime == "sql":
		out["database"] = lesson.database
	if lesson.skills:
		out["skills"] = split_skills(lesson.skills)
	note = pick(lesson.translations, "support_note", lesson.support_note or "")
	if note:
		out["support_note"] = note
	if lesson.teacher_review_recommended:
		out["teacher_review_recommended"] = True
	if lesson.curriculum_tags:
		out["curriculum_tags"] = list_of(lesson.curriculum_tags)
	if lesson.learning_objectives:
		out["learning_objectives"] = list_of(lesson.learning_objectives)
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


@frappe.whitelist(allow_guest=True)
def get_rewards():
	"""The current user's own stars, points, level and badges (see codelab/rewards.py). Read-only: badges are awarded when an
	attempt is saved. With stars switched off for the student's class only {"enabled": False, "sound_allowed": ...} is sent."""
	return rewards.summary(_require_user())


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
	task = _task_row(lesson_id, task_id, ["name", "tests", "hints", "task_type", "spec"])
	activity = is_activity(task.task_type)
	actual_total = 1 if activity else len(loads(task.tests, []))  # an activity counts as one check
	actual_hints = len(loads(task.hints, []))
	if activity:
		_activity_answer(code)  # the answer is stored as JSON text in the code field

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

	# A robot task with a class leaderboard keeps its best step count. It is worked out on the marker BEFORE the progress row is
	# locked (a call to another service must not hold a database lock) and never taken from the browser.
	metric = _leaderboard_metric(task, code) if tests_total and tests_passed == tests_total else None
	# A challenge task (a score and Bronze / Silver / Gold tiers) is checked again on the marker too; its score and stars come from there.
	challenge = _challenge_result(task, code) if tests_total and tests_passed == tests_total else None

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
				"score": challenge["score"] if challenge else None,
				"stars": challenge["stars"] if challenge else 0,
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
			if metric is not None and (not progress.best_metric or metric < progress.best_metric):
				progress.best_metric = metric
			if challenge:
				from codelab.challenges import is_better

				if is_better(challenge["score"], progress.best_score, challenge["lower"]):
					progress.best_score = challenge["score"]
				progress.stars = max(progress.stars or 0, challenge["stars"])
			elif _is_challenge_task(task):
				progress.stars = max(progress.stars or 0, 1)  # passed, but the marker could not give a tier: Bronze at least
			else:
				progress.stars = max(
					progress.stars or 0,
					task_stars(progress.attempts == 1, progress.hints_used or 0, bool(progress.solution_viewed)),
				)
		elif progress.status != "Completed":
			progress.status = "In progress"
		progress.save(ignore_permissions=True)
	except Exception:
		frappe.db.rollback(save_point="codelab_save_attempt")
		raise

	if attempt.passed:
		try:
			rewards.sync(user)  # new badges; a problem here must never lose the attempt
		except Exception:
			frappe.log_error(title="Code Lab: badges could not be updated")

	return _attempt_result(attempt.name, user, lesson_id, task_id)


def _challenge_result(task, answer_text):
	"""For a challenge task: {score, stars, lower} of an answer that PASSES, worked out on the marker; None otherwise (no challenge, the
	answer does not pass, or the marker cannot be reached). The browser's own numbers are never used."""
	from codelab.challenges import CHALLENGE_TYPES, challenge_of, verify

	if task.task_type not in CHALLENGE_TYPES:
		return None
	spec = loads(task.spec, {})
	if challenge_of(spec) is None:
		return None
	try:
		answer = _activity_answer(answer_text)
	except InvalidAttempt:
		return None
	return verify(task.task_type, spec, answer)


def _is_challenge_task(task) -> bool:
	from codelab.challenges import CHALLENGE_TYPES, challenge_of

	return task.task_type in CHALLENGE_TYPES and challenge_of(loads(task.spec, {})) is not None


def _leaderboard_metric(task, answer_text):
	"""For a robot task with a class leaderboard: the step count of an answer that PASSES, worked out on the marker.
	None when the task has no leaderboard, the answer does not pass, or the marker cannot be reached."""
	if task.task_type != "robot_grid":
		return None
	spec = loads(task.spec, {})
	if not isinstance(spec, dict) or spec.get("leaderboard") is not True:
		return None
	from codelab.assess import marking
	from codelab.exceptions import CheckerUnavailable

	try:
		out = marking.check_activity("robot_grid", spec, _activity_answer(answer_text))
	except (CheckerUnavailable, InvalidAttempt):
		return None
	if not out.get("passed"):
		return None
	steps = ((out.get("details") or {}).get("metrics") or {}).get("steps")
	return steps if isinstance(steps, int) and not isinstance(steps, bool) and steps > 0 else None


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


def _activity_answer(answer) -> dict:
	"""An activity answer arrives as JSON text (or an object) holding an object. Anything else is refused."""
	if isinstance(answer, str):
		if len(answer) > MAX_ACTIVITY_ANSWER_CHARS:
			raise InvalidAttempt(_("The answer is too long (the limit is {0} characters).").format(MAX_ACTIVITY_ANSWER_CHARS))
		try:
			answer = json.loads(answer)
		except ValueError:
			raise InvalidAttempt(_("The answer is not in the expected format.")) from None
	if not isinstance(answer, dict) or len(json.dumps(answer)) > MAX_ACTIVITY_ANSWER_CHARS:
		raise InvalidAttempt(_("The answer is not in the expected format."))
	return answer


@frappe.whitelist(allow_guest=True, methods=["POST"])
def check_task(lesson_id, task_id, answer):
	"""Check an answer to an activity (quiz, match, sort, hotspot, story, typing, file explorer, spreadsheet, blanks).

	The browser never has the correct answers, so the check happens here: the marker runs the same checker code the
	local demo runs in the browser. The reply is { passed, score, details }; `details` is feedback for THIS answer
	(for example the reasons for the warning signs the student marked), never the whole answer key.
	Nothing is stored: pressing Check also calls save_attempt, as for code.
	"""
	from codelab.assess import marking, service

	user = _require_user()
	lesson_id = _text(lesson_id, "lesson_id", 140)
	task_id = _text(task_id, "task_id", 140)
	_published_lesson(lesson_id)
	task = _task_row(lesson_id, task_id, ["task_type", "spec"])
	if not is_activity(task.task_type):
		raise InvalidAttempt(_("This task is checked in your browser."))
	value = _activity_answer(answer)
	service.check_save_rate(user)
	return marking.check_activity(task.task_type, loads(task.spec, {}), value)


@frappe.whitelist(allow_guest=True)
def get_task_stat(lesson_id, task_id):
	"""For a task with a class leaderboard (best steps): how this student's best compares with their classmates'.

	Only numbers come back: the student's own best, the class best, a rank and a percentage. Never a name or an id. A student in no
	class, or in a class where fewer than three people have a result, gets no comparison (`shown` is false), so "the class best"
	can never point at one person.
	"""
	from codelab.leaderboard import class_stat

	user = _require_user()
	lesson_id = _text(lesson_id, "lesson_id", 140)
	task_id = _text(task_id, "task_id", 140)
	_published_lesson(lesson_id)
	task = _task_row(lesson_id, task_id, ["task_type", "spec"])
	from codelab.challenges import CHALLENGE_TYPES, challenge_of, student_stat

	if task.task_type in CHALLENGE_TYPES:
		challenge_spec = loads(task.spec, {})
		if challenge_of(challenge_spec) is not None:
			return student_stat(user, lesson_id, task_id, challenge_spec)
	spec = loads(task.spec, {}) if task.task_type == "robot_grid" else {}
	if not isinstance(spec, dict) or spec.get("leaderboard") is not True:
		return {"available": False}
	key = {"lesson": lesson_id, "task_id": task_id}
	mine = frappe.db.get_value("Lab Task Progress", {**key, "student": user}, "best_metric")
	classes = institutes.student_class_names(user)
	if not classes:
		return {"available": True, "in_class": False, "metric": "steps", "mine": mine or None, "shown": False}
	peers = sorted({s for students in institutes.class_roster(classes, real_only=True).values() for s in students if s != user})
	others = (
		frappe.get_all("Lab Task Progress", filters={**key, "student": ["in", peers]}, pluck="best_metric") if peers else []
	)
	return {"available": True, "in_class": True, "metric": "steps", **class_stat(mine or None, others)}


def _challenge_spec(lesson_id: str, task_id: str) -> dict:
	"""The full spec of a challenge task (a teacher or an admin asks), or a 404."""
	from codelab.challenges import CHALLENGE_TYPES, challenge_of

	task = _task_row(lesson_id, task_id, ["task_type", "spec"])
	spec = loads(task.spec, {}) if task.task_type in CHALLENGE_TYPES else {}
	if challenge_of(spec) is None:
		frappe.throw(_("This task is not a challenge."), frappe.DoesNotExistError)
	return spec


@frappe.whitelist(allow_guest=True)
def list_challenges():
	"""Every challenge in the published lessons (teachers and admins)."""
	from codelab.challenges import challenge_tasks

	_require_teacher()
	return challenge_tasks()


@frappe.whitelist(allow_guest=True)
def get_challenge_board(class_name, lesson_id, task_id):
	"""A class's leaderboard for one challenge, WITH names (teachers of that class, and admins), and its settings."""
	from codelab.challenges import teacher_board

	user = _require_teacher()
	cls = _own_class(user, class_name)
	lesson_id = _text(lesson_id, "lesson_id", 140)
	task_id = _text(task_id, "task_id", 140)
	_published_lesson(lesson_id)
	return teacher_board(cls.name, lesson_id, task_id, _challenge_spec(lesson_id, task_id))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def set_challenge_board(class_name, lesson_id, task_id, hidden=None, window_start_ms=None, window_end_ms=None, clear_window=0, reset=0):
	"""Hide or show the class numbers of a challenge, set a challenge day (a window of time in which attempts count; the times are
	milliseconds since the epoch, like the timed tests), clear it, or reset the leaderboard (attempts before now stop counting;
	nothing is deleted)."""
	from codelab.assess import clock
	from codelab.challenges import update_setting

	user = _require_teacher()
	cls = _own_class(user, class_name)
	lesson_id = _text(lesson_id, "lesson_id", 140)
	task_id = _text(task_id, "task_id", 140)
	_published_lesson(lesson_id)
	_challenge_spec(lesson_id, task_id)
	flag = lambda v: str(v).lower() in ("1", "true", "yes")  # noqa: E731
	times = {}
	for name, value in (("window_start", window_start_ms), ("window_end", window_end_ms)):
		if value in (None, ""):
			continue
		try:
			times[name] = clock.from_ms(_int(value, name))
		except (ValueError, OverflowError, OSError):
			raise InvalidAttempt(_("{0} must be a date and time.").format(name)) from None
	if len(times) == 2 and times["window_end"] <= times["window_start"]:
		raise InvalidAttempt(_("The challenge window must end after it starts."))
	update_setting(
		cls.name, lesson_id, task_id,
		hidden=None if hidden is None else flag(hidden),
		window_start=times.get("window_start"),
		window_end=times.get("window_end"),
		clear_window=flag(clear_window),
		reset=flag(reset),
	)
	return teacher_board_after(cls.name, lesson_id, task_id)


def teacher_board_after(class_name: str, lesson_id: str, task_id: str) -> dict:
	from codelab.challenges import teacher_board

	return teacher_board(class_name, lesson_id, task_id, _challenge_spec(lesson_id, task_id))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def reveal_solution(lesson_id, task_id):
	"""The solution of a task, but only once the user has attempted that task at least once."""
	user = _require_user()
	lesson_id = _text(lesson_id, "lesson_id", 140)
	task_id = _text(task_id, "task_id", 140)

	lesson = _published_lesson(lesson_id)
	task = _task_row(lesson_id, task_id, ["name", "solution", "task_type"])

	if not frappe.db.exists("Lab Task Attempt", {"student": user, "lesson": lesson_id, "task_id": task_id}):
		frappe.throw(_("Try the task and press Check at least once before looking at the solution."), frappe.PermissionError)

	progress = _lock_progress(user, lesson_id, task_id)
	if not progress.solution_viewed:
		progress.solution_viewed = 1
		progress.save(ignore_permissions=True)
	progress.add_comment("Info", _("Solution viewed by {0}").format(user))
	return {"solution": decode_solution(lesson.runtime, task.task_type, task.solution), "solution_viewed": True}


# ---------------------------------------------------------------------------
# courses and the student home
# ---------------------------------------------------------------------------
COURSE_FIELDS = [
	"name", "title", "description", "grade_band", "category", "icon", "accent_color", "estimated_hours", "sequence",
	"translations", "curriculum_tags", "learning_objectives", "learning_path", "path_level", "recommended_prerequisite",
]  # fmt: skip


def _course_dict(course) -> dict:
	return {
		"slug": course.name,
		"title": pick(course.translations, "title", course.title),
		"description": pick(course.translations, "description", course.description or ""),
		"grade_band": course.grade_band or "",
		"category": course.category,
		"icon": course.icon,
		"accent_color": course.accent_color,
		"estimated_hours": course.estimated_hours or 0,
		"sequence": course.sequence or 0,
		"curriculum_tags": list_of(course.curriculum_tags),
		"learning_objectives": list_of(course.learning_objectives),
		"path": course.learning_path or None,
		"level": course.path_level or None,
		"recommended_prerequisite": course.recommended_prerequisite or None,
	}


def _path_levels(course) -> list[dict]:
	"""The published courses (with lessons) on this course's learning path, beginner first. Empty when the course has no path."""
	if not course.learning_path:
		return []
	peers = frappe.get_all(
		"Lab Course",
		filters={"is_published": 1, "learning_path": course.learning_path},
		fields=["name", "title", "grade_band", "path_level", "translations"],
	)
	with_lessons = set(frappe.get_all("Lab Lesson", filters={"is_published": 1, "course": ["in", [p.name for p in peers]]}, pluck="course"))
	levels = [
		{"slug": p.name, "title": pick(p.translations, "title", p.title), "grade_band": p.grade_band or "", "level": p.path_level}
		for p in peers
		if p.name in with_lessons or p.name == course.name
	]
	return sorted(levels, key=lambda c: level_rank(c["level"]))


def _task_counts() -> dict:
	return dict(
		frappe.db.sql("select parent, count(*) from `tabLab Task` where parenttype = 'Lab Lesson' group by parent")
	)


def _published_catalog(course_slug=None):
	"""(courses, {course: [lessons]}, {lesson: task count}) for published courses and published lessons."""
	filters = {"is_published": 1}
	if course_slug:
		filters["name"] = course_slug
	courses = frappe.get_all("Lab Course", filters=filters, fields=COURSE_FIELDS, order_by="sequence asc, title asc")
	if not courses:
		return [], {}, {}
	lessons = frappe.get_all(
		"Lab Lesson",
		filters={"is_published": 1, "course": ["in", [c.name for c in courses]]},
		fields=["name", "title", "course", "grade", "runtime", "sequence", "sequence_in_course", "translations"],
	)
	by_course = {}
	for lesson in lessons:
		lesson.title = pick(lesson.translations, "title", lesson.title)
		by_course.setdefault(lesson.course, []).append(lesson)
	return courses, by_course, _task_counts()


def _student_progress(user: str):
	"""({lesson: tasks completed}, {lesson: last attempt}, {lessons attempted}) for one student.

	Only progress rows of tasks that still exist count as completed (an import can remove tasks).
	"""
	completed = {
		lesson: int(n)
		for lesson, n in frappe.db.sql(
			"""
			select p.lesson, count(*)
			from `tabLab Task Progress` p
			inner join `tabLab Task` t on t.parent = p.lesson and t.parenttype = 'Lab Lesson' and t.task_id = p.task_id
			where p.student = %s and p.status = 'Completed'
			group by p.lesson
			""",
			(user,),
		)
	}
	attempted, last = set(), {}
	for lesson, attempts, last_on in frappe.db.sql(
		"select lesson, sum(attempts), max(last_attempt_on) from `tabLab Task Progress` where student = %s group by lesson",
		(user,),
	):
		if attempts:
			attempted.add(lesson)
		if last_on:
			last[lesson] = last_on
	return completed, last, attempted


def _course_rows(user: str, course_slug=None):
	"""[(course, lesson rows with this student's status, course totals)] for published courses."""
	courses, by_course, task_counts = _published_catalog(course_slug)
	limit = institutes.course_limit(user)
	if limit is not None:
		courses = [c for c in courses if c.name in limit]
	completed, last, attempted = _student_progress(user)
	out = []
	for course in courses:
		rows = stats.lesson_rows(by_course.get(course.name, []), task_counts, completed, attempted, last)
		out.append((course, rows, stats.course_totals(rows)))
	return out


def _lesson_dict(row: dict) -> dict:
	out = {k: v for k, v in row.items() if k != "last_attempt_on"}
	out["last_attempt_on"] = str(row["last_attempt_on"]) if row["last_attempt_on"] else None
	return out


@frappe.whitelist(allow_guest=True)
def get_courses():
	"""Published courses that have lessons, with this student's completed task counts and percentages."""
	user = _require_user()
	return [
		{**_course_dict(course), **totals, "next_lesson_id": stats.next_lesson_id(rows)}
		for course, rows, totals in _course_rows(user)
		if rows
	]


@frappe.whitelist(allow_guest=True)
def get_course(slug):
	"""One published course: its details, the lessons in order with this student's status, and where to continue."""
	user = _require_user()
	slug = _text(slug, "slug", 140)
	found = _course_rows(user, slug)
	if not found:
		frappe.throw(_("Course {0} was not found.").format(slug), frappe.DoesNotExistError)
	course, rows, totals = found[0]
	extra = {
		x.name: x
		for x in frappe.get_all(
			"Lab Lesson",
			filters={"course": course.name, "is_published": 1},
			fields=["name", "teacher_review_recommended", "learning_objectives", "curriculum_tags"],
		)
	}
	return {
		**_course_dict(course),
		**totals,
		"lessons": [
			{
				**_lesson_dict(r),
				"teacher_review_recommended": bool(extra.get(r["id"]) and extra[r["id"]].teacher_review_recommended),
				"learning_objectives": list_of(extra[r["id"]].learning_objectives) if r["id"] in extra else [],
				"curriculum_tags": list_of(extra[r["id"]].curriculum_tags) if r["id"] in extra else [],
			}
			for r in rows
		],
		"next_lesson_id": stats.next_lesson_id(rows),
		"started": totals["status"] != stats.NOT_STARTED,
		"path_levels": _path_levels(course),
	}


@frappe.whitelist(allow_guest=True)
def get_home():
	"""Everything the student home page shows, in one call. Only the current student's own data."""
	user = _require_user()
	course_rows = _course_rows(user)
	lesson_index = {r["id"]: (course, rows, r) for course, rows, _totals in course_rows for r in rows}

	attempts = frappe.get_all(
		"Lab Task Attempt",
		filters={"student": user},
		fields=["lesson", "task_id", "passed", "tests_passed", "tests_total", "time_spent_seconds", "attempted_on"],
		order_by="attempted_on desc, creation desc",
		limit_page_length=30,
	)
	attempts = [a for a in attempts if a.lesson in lesson_index]
	task_numbers = _task_numbers({a.lesson for a in attempts})

	recent = []
	for a in attempts[:10]:
		course, _rows, lesson = lesson_index[a.lesson]
		recent.append(
			{
				"lesson_id": a.lesson,
				"lesson_title": lesson["title"],
				"course_slug": course.name,
				"course_title": course.title,
				"task_id": a.task_id,
				"task_number": task_numbers.get((a.lesson, a.task_id)),
				"passed": bool(a.passed),
				"score": stats.score_percent(a.tests_passed, a.tests_total),
				"time_spent_seconds": a.time_spent_seconds or 0,
				"attempted_on": str(a.attempted_on),
			}
		)

	today = getdate(nowdate())
	per_day = {
		getdate(day): int(n)
		for day, n in frappe.db.sql(
			"""
			select date(attempted_on), count(*) from `tabLab Task Attempt`
			where student = %s and attempted_on >= %s
			group by date(attempted_on)
			""",
			(user, today - timedelta(days=400)),
		)
	}

	started = []
	for course, rows, totals in course_rows:
		if totals["status"] == stats.NOT_STARTED:
			continue
		touched = [r["last_attempt_on"] for r in rows if r["last_attempt_on"]]
		started.append(
			{
				**_course_dict(course),
				**totals,
				"next_lesson_id": stats.next_lesson_id(rows),
				"last_activity": str(max(touched)) if touched else None,
			}
		)
	started.sort(key=lambda c: c["last_activity"] or "", reverse=True)

	return {
		"continue_learning": _continue_learning(attempts, lesson_index, task_numbers),
		"course_progress": started,
		"recent_results": recent,
		"weekly_activity": stats.weekly_activity(per_day, today),
		"total_completed_tasks": sum(totals["completed_tasks"] for _c, _r, totals in course_rows),
		"streak_days": stats.current_streak(set(per_day), today),
		"upcoming_tests": student_tests(user),
	}


def _task_numbers(lessons: set) -> dict:
	"""{(lesson, task_id): position of the task in its lesson, from 1}."""
	if not lessons:
		return {}
	return {
		(lesson, task_id): sequence
		for lesson, task_id, sequence in frappe.db.sql(
			"select parent, task_id, sequence from `tabLab Task` where parenttype = 'Lab Lesson' and parent in %s",
			(list(lessons),),
		)
	}


def _continue_learning(attempts, lesson_index, task_numbers):
	"""The last lesson and task the student worked on; the next lesson when that lesson is finished."""
	if not attempts:
		return None
	last = attempts[0]
	course, rows, lesson = lesson_index[last.lesson]
	if lesson["status"] != stats.COMPLETED:
		return {
			"reason": "continue",
			"course_slug": course.name,
			"course_title": course.title,
			"accent_color": course.accent_color,
			"icon": course.icon,
			"lesson_id": lesson["id"],
			"lesson_title": lesson["title"],
			"task_id": last.task_id,
			"task_number": task_numbers.get((last.lesson, last.task_id)),
			"task_count": lesson["task_count"],
			"completed_tasks": lesson["completed_tasks"],
		}
	next_id = stats.next_lesson_id(rows)
	if not next_id:
		return None  # the whole course is finished
	nxt = next(r for r in rows if r["id"] == next_id)
	return {
		"reason": "next_lesson",
		"course_slug": course.name,
		"course_title": course.title,
		"accent_color": course.accent_color,
		"icon": course.icon,
		"lesson_id": nxt["id"],
		"lesson_title": nxt["title"],
		"task_id": None,
		"task_number": None,
		"task_count": nxt["task_count"],
		"completed_tasks": nxt["completed_tasks"],
	}


# ---------------------------------------------------------------------------
# classes (teachers and admins)
# ---------------------------------------------------------------------------
def _require_teacher() -> str:
	user = _require_user()
	if not in_staff_view(user):
		frappe.throw(_("Only teachers can see classes."), frappe.PermissionError)
	return user


def _class_members(class_names: list[str]) -> dict:
	"""{class: [student users]}, each student once."""
	return institutes.class_roster(class_names)  # active students only: an ended membership leaves the live roster


def _teaching_courses():
	"""[(course, task count)] for published courses with tasks: what class completion is measured against."""
	courses, by_course, task_counts = _published_catalog()
	out = []
	for course in courses:
		tasks = sum(task_counts.get(lesson.name, 0) for lesson in by_course.get(course.name, []))
		if tasks:
			out.append((course, tasks))
	return out


def _completed_by_student_course(students: list[str]) -> dict:
	"""{(student, course): completed tasks in published lessons}."""
	if not students:
		return {}
	return {
		(student, course): int(n)
		for student, course, n in frappe.db.sql(
			"""
			select p.student, l.course, count(*)
			from `tabLab Task Progress` p
			inner join `tabLab Task` t on t.parent = p.lesson and t.parenttype = 'Lab Lesson' and t.task_id = p.task_id
			inner join `tabLab Lesson` l on l.name = p.lesson and l.is_published = 1
			where p.status = 'Completed' and p.student in %s
			group by p.student, l.course
			""",
			(list(students),),
		)
	}


def _last_active(students: list[str]) -> dict:
	if not students:
		return {}
	return {
		student: str(last)
		for student, last in frappe.db.sql(
			"select student, max(last_attempt_on) from `tabLab Task Progress` where student in %s group by student",
			(list(students),),
		)
		if last
	}


@frappe.whitelist(allow_guest=True)
def get_my_classes():
	"""Classes the current teacher teaches (admins see all): student counts and class-wide completion.

	`completion_percent` per course = tasks completed by the class / (students x tasks in the course).
	Read-only; no student is named here (see get_class_overview).
	"""
	user = _require_teacher()
	names = institutes.class_names(user, include_archived=False)
	classes = frappe.get_all(
		"Lab Class",
		filters={"name": ["in", names or [""]]},
		fields=["name", "title", "grade", "academic_year", "teacher", "rewards_enabled", "sound_allowed", "institute", "status", "is_practice"],
		order_by="academic_year desc, grade asc, title asc",
	)
	members = _class_members([c.name for c in classes])
	# the numbers that describe a class leave practice accounts (interns) out, unless the whole class is a practice class
	real = institutes.class_roster([c.name for c in classes], real_only=True)
	everyone = sorted({s for students in members.values() for s in students})
	completed = _completed_by_student_course(everyone)
	teaching = _teaching_courses()

	out = []
	for c in classes:
		students = members[c.name]
		counted = students if c.is_practice else real[c.name]
		courses = []
		for course, tasks in teaching:
			done = sum(completed.get((s, course.name), 0) for s in counted)
			courses.append(
				{
					"slug": course.name,
					"title": course.title,
					"icon": course.icon,
					"accent_color": course.accent_color,
					"task_count": tasks,
					"completed_tasks": done,
					"completion_percent": stats.percent(done, len(counted) * tasks),
				}
			)
		done_all = sum(x["completed_tasks"] for x in courses)
		total_all = len(counted) * sum(x["task_count"] for x in courses)
		out.append(
			{
				"name": c.name,
				"title": c.title,
				"grade": c.grade,
				"academic_year": c.academic_year,
				"teacher": c.teacher,
				"student_count": len(students),
				"is_practice": bool(c.is_practice),
				"completion_percent": stats.percent(done_all, total_all),
				"rewards_enabled": c.rewards_enabled is None or bool(c.rewards_enabled),
				"sound_allowed": c.sound_allowed is None or bool(c.sound_allowed),
				"courses": courses,
			}
		)
	return out


@frappe.whitelist(allow_guest=True, methods=["POST"])
def set_class_options(class_name, rewards_enabled=None, sound_allowed=None):
	"""A teacher switches the display of stars, badges and levels, or the permission for sound effects, for one class.
	Only what is given changes. Nothing is deleted: switching rewards back on shows everything the students earned."""
	user = _require_teacher()
	cls = _own_class(user, class_name)
	changes = {}
	for field, value in (("rewards_enabled", rewards_enabled), ("sound_allowed", sound_allowed)):
		if value is not None:
			changes[field] = 1 if value in (1, "1", True, "true", "True") else 0
	if changes:
		frappe.db.set_value("Lab Class", cls.name, changes)
	row = frappe.db.get_value("Lab Class", cls.name, ["rewards_enabled", "sound_allowed"], as_dict=True)
	return {"rewards_enabled": row.rewards_enabled is None or bool(row.rewards_enabled), "sound_allowed": row.sound_allowed is None or bool(row.sound_allowed)}


def _own_class(user: str, class_name: str) -> frappe._dict:
	"""A class this teacher teaches (any class for an admin). Someone else's class looks like a missing one."""
	class_name = _text(class_name, "class_name", 140)
	cls = frappe.db.get_value(
		"Lab Class", class_name, ["name", "title", "grade", "academic_year", "teacher", "institute"], as_dict=True
	)
	if not cls or not institutes.can_access_class(user, class_name):
		frappe.throw(_("Class {0} was not found.").format(class_name), frappe.DoesNotExistError)
	return cls


@frappe.whitelist(allow_guest=True)
def get_class_overview(class_name):
	"""The students of one class with completion per course and the date they were last active."""
	user = _require_teacher()
	cls = _own_class(user, class_name)
	students = _class_members([cls.name])[cls.name]
	teaching = _teaching_courses()
	completed = _completed_by_student_course(students)
	last_active = _last_active(students)
	people = {
		u.name: u
		for u in frappe.get_all(
			"User", filters={"name": ["in", students or [""]]}, fields=["name", "full_name", "user_image"]
		)
	}
	total_tasks = sum(tasks for _c, tasks in teaching)
	handles = institutes.handles_for(students)

	rows = []
	for student in students:
		person = people.get(student)
		per_course = {}
		for course, tasks in teaching:
			done = completed.get((student, course.name), 0)
			per_course[course.name] = {"completed_tasks": done, "percent": stats.percent(done, tasks)}
		done_all = sum(x["completed_tasks"] for x in per_course.values())
		rows.append(
			{
				"user": handles[student],  # a teacher sees the username, never the email
				"full_name": (person.full_name if person else None) or student,
				"image": (person.user_image if person else None) or None,
				"completed_tasks": done_all,
				"task_count": total_tasks,
				"completion_percent": stats.percent(done_all, total_tasks),
				"courses": per_course,
				"last_active": last_active.get(student),
			}
		)
	rows.sort(key=lambda r: r["full_name"].lower())
	return {
		"class": {
			"name": cls.name,
			"title": cls.title,
			"grade": cls.grade,
			"academic_year": cls.academic_year,
			"student_count": len(students),
		},
		"courses": [
			{
				"slug": c.name,
				"title": c.title,
				"icon": c.icon,
				"accent_color": c.accent_color,
				"task_count": tasks,
			}
			for c, tasks in teaching
		],
		"students": rows,
	}


def _attempts_payload(student: str, institute: str) -> list[dict]:
	"""The 20 most recent attempts of one student in one institute (no code)."""
	attempts = frappe.get_all(
		"Lab Task Attempt",
		filters={"student": student, "institute": institute},
		fields=["name", "lesson", "task_id", "passed", "tests_passed", "tests_total", "time_spent_seconds", "attempted_on"],
		order_by="attempted_on desc, creation desc",
		limit_page_length=20,
	)
	lessons = {
		x.name: x
		for x in frappe.get_all(
			"Lab Lesson", filters={"name": ["in", list({a.lesson for a in attempts}) or [""]]}, fields=["name", "title"]
		)
	}
	numbers = _task_numbers({a.lesson for a in attempts})
	return [
		{
			"attempt": a.name,
			"lesson_id": a.lesson,
			"lesson_title": lessons[a.lesson].title if a.lesson in lessons else a.lesson,
			"task_id": a.task_id,
			"task_number": numbers.get((a.lesson, a.task_id)),
			"passed": bool(a.passed),
			"tests_passed": a.tests_passed,
			"tests_total": a.tests_total,
			"time_spent_seconds": a.time_spent_seconds or 0,
			"attempted_on": str(a.attempted_on),
		}
		for a in attempts
	]


@frappe.whitelist(allow_guest=True)
def get_student_attempts(class_name, student):
	"""The 20 most recent attempts of one student of the teacher's class (no code; see get_attempt_code)."""
	user = _require_teacher()
	cls = _own_class(user, class_name)
	student = institutes.resolve_handle(_text(student, "student", 140)) or ""
	if student not in _class_members([cls.name])[cls.name]:
		frappe.throw(_("{0} is not in this class.").format(student), frappe.DoesNotExistError)
	return _attempts_payload(student, cls.institute)


@frappe.whitelist(allow_guest=True)
def get_attempt_code(attempt):
	"""What a student submitted in one attempt, for the teacher of that student's class (read-only).

	This is the student's own code, never the task's solution. Web lessons store {"html", "css", "js"} as JSON text.
	"""
	user = _require_teacher()
	attempt = _text(attempt, "attempt", 140)
	row = frappe.db.get_value(
		"Lab Task Attempt", attempt, ["name", "student", "lesson", "task_id", "code", "passed", "attempted_on", "institute"], as_dict=True
	)
	allowed = row and (is_admin(user) or (row.institute == institutes.active_institute(user) and row.student in student_ids_taught_by(user)))  # an institute admin's scope is every active student of the institute
	if not allowed:
		frappe.throw(_("Attempt {0} was not found.").format(attempt), frappe.DoesNotExistError)
	runtime, title = frappe.db.get_value("Lab Lesson", row.lesson, ["runtime", "title"]) or ("python", row.lesson)
	return {
		"attempt": row.name,
		"student": institutes.handle_for(row.student),
		"lesson_id": row.lesson,
		"lesson_title": title,
		"task_id": row.task_id,
		"runtime": runtime,
		"code": row.code or "",
		"passed": bool(row.passed),
		"attempted_on": str(row.attempted_on),
		**task_view_fields(row.lesson, row.task_id),
	}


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


# ---------------------------------------------------------------------------
# tests (timed assessments): the code lives in codelab.assess; these names keep the API in one place
# ---------------------------------------------------------------------------
from codelab.assess.student import (  # noqa: E402,F401
	get_test_intro,
	get_test_result,
	get_test_session,
	get_upcoming_tests,
	record_focus_lost,
	save_answer,
	start_test,
	submit_test,
)
from codelab.assess.teacher import (  # noqa: E402,F401
	browse_course_tasks,
	close_test,
	create_test,
	delete_test,
	duplicate_test,
	export_results_csv,
	get_attempt_detail,
	get_test,
	get_test_results,
	list_tests,
	override_score,
	preview_test,
	publish_test,
	release_results,
	retry_marking,
	set_attempt_comment,
	unpublish_test,
	update_test,
)
from codelab.certificates.api import (  # noqa: E402,F401
	approve_certificates,
	download_certificate,
	download_class_zip,
	get_certificate_overview,
	get_class_certificates,
	get_eligibility_report,
	get_my_certificates,
	list_certificates,
	preview_certificate,
	reissue_certificate,
	revoke_certificate,
	send_certificate_email,
	verify_certificate,
)
from codelab.class_heatmap import get_class_heatmap, get_heatmap_cell  # noqa: E402,F401
from codelab.institute_api import (  # noqa: E402,F401
	add_class_students,
	add_institute_admin,
	archive_class,
	end_institute_membership,
	get_audit_log,
	get_certificate_provider,
	get_class_page,
	get_institute,
	get_institute_admin_overview,
	get_institute_student_attempts,
	get_institute_student_cell,
	get_institute_student_heatmap,
	get_roster_candidates,
	list_course_choices,
	list_institute_students,
	list_institutes,
	list_memberships,
	move_class_student,
	preview_roster_import,
	remove_class_student,
	remove_institute_image,
	remove_provider_signature,
	reset_member_passwords,
	run_roster_import,
	save_certificate_provider,
	save_class,
	save_institute,
	save_membership,
	search_users,
	set_institute_status,
	set_membership_access,
	set_membership_courses,
	upload_institute_image,
	upload_provider_signature,
)
from codelab.institute_export import export_institute_data  # noqa: E402,F401
