"""Shared helpers for lesson content: validation, JSON fields and the lesson JSON <-> DocType mapping."""

import json
import re

import frappe
from frappe import _

from codelab.taskspec import CODE, TASK_TYPES, is_activity, public_spec

ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$")
SLUG_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{0,99}$")


def slugify(title: str) -> str:
	return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or "track"


def normalize_skills(value) -> str:
	"""Skills are tags. Stored as a lowercase, de-duplicated, comma-separated string."""
	if not value:
		return ""
	items = value if isinstance(value, (list, tuple)) else str(value).split(",")
	seen = []
	for item in items:
		tag = re.sub(r"\s+", " ", str(item)).strip().lower()
		if tag and tag not in seen:
			seen.append(tag)
	return ", ".join(seen)


def clean_list(value) -> str:
	"""A list of short texts from a lesson/course file -> the JSON text stored in the field ("" for none)."""
	if not isinstance(value, (list, tuple)):
		return ""
	items = [str(v).strip() for v in value if str(v).strip()]
	return dumps(items) if items else ""


def list_of(text) -> list[str]:
	"""The stored JSON text back to a list (a broken value reads as none)."""
	try:
		value = loads(text, [])
	except ValueError:
		return []
	return [str(v) for v in value] if isinstance(value, list) else []


def split_skills(value) -> list[str]:
	return [s for s in (value or "").split(", ") if s]


def loads(text, default=None):
	"""Parse a JSON text field; blank text gives `default`."""
	if text is None or str(text).strip() == "":
		return default
	return json.loads(text)


def dumps(value) -> str:
	return json.dumps(value, ensure_ascii=False, indent=1, sort_keys=False)


def uses_json_code(runtime: str) -> bool:
	"""Web lessons keep html/css/js together, so their starter and solutions are stored as JSON text."""
	return runtime == "web"


def encode_code(runtime: str, value) -> str:
	"""Starter/solution from the lesson JSON -> text for a Code field."""
	if value is None:
		return ""
	if uses_json_code(runtime):
		return dumps(value)
	return value


def decode_code(runtime: str, text):
	"""Text of a Code field -> the value used in the lesson JSON."""
	if uses_json_code(runtime):
		return json.loads(text) if (text or "").strip() else {}
	return text or ""


def decode_solution(runtime: str, task_type: str | None, text):
	"""A task's stored solution as the lesson JSON has it: the canonical answer (an object) for an activity, else the code."""
	if is_activity(task_type):
		return loads(text, None)
	return decode_code(runtime, text)


def encode_solution(runtime: str, task_type: str | None, value) -> str:
	if is_activity(task_type):
		return "" if value is None else dumps(value)
	return encode_code(runtime, value)


def task_view_fields(lesson: str, task_id: str) -> dict:
	"""For screens that show a student's answer: the task type and the PUBLIC spec (enough to put the answer into words).
	Empty for a code task."""
	row = frappe.db.get_value(
		"Lab Task", {"parent": lesson, "parenttype": "Lab Lesson", "task_id": task_id}, ["task_type", "spec"], as_dict=True
	)
	if not row or not is_activity(row.task_type):
		return {}
	try:
		return {"task_type": row.task_type, "spec": public_spec(row.task_type, loads(row.spec, {}))}
	except (KeyError, TypeError, ValueError, AttributeError):
		return {"task_type": row.task_type, "spec": None}


def validate_lesson(doc) -> None:
	"""Called by Lab Lesson.validate. Raises with a readable message on bad content."""
	doc.lesson_id = (doc.lesson_id or "").strip()
	if not ID_PATTERN.match(doc.lesson_id):
		frappe.throw(_("Lesson ID may only use letters, numbers, dashes and underscores."))
	if doc.runtime == "sql" and not (doc.database or "").strip():
		frappe.throw(_("SQL lessons need a database id."))
	doc.skills = normalize_skills(doc.skills)

	if uses_json_code(doc.runtime):
		_expect_json_object(doc.starter, _("Starter"), allow_blank=True)
	if doc.runtime not in ("python", "web", "sql", "activity"):
		frappe.throw(_("Unknown runtime."))

	if doc.is_published and not doc.tasks:
		frappe.throw(_("A published lesson needs at least one task."))

	seen = set()
	for i, task in enumerate(doc.tasks, start=1):
		label = _("Task {0}").format(i)
		task.task_id = (task.task_id or "").strip()
		if not ID_PATTERN.match(task.task_id):
			frappe.throw(_("{0}: task ID may only use letters, numbers, dashes and underscores.").format(label))
		if task.task_id in seen:
			frappe.throw(_("{0}: task ID {1} is used twice in this lesson.").format(label, task.task_id))
		seen.add(task.task_id)
		task.sequence = i
		task.skills = normalize_skills(task.skills)

		hints = _parse(task.hints, _("{0}: hints").format(label), default=[])
		if not isinstance(hints, list) or not all(isinstance(h, str) for h in hints):
			frappe.throw(_("{0}: hints must be a JSON list of text.").format(label))

		task.task_type = (task.task_type or CODE).strip()
		if task.task_type != CODE and task.task_type not in TASK_TYPES:
			frappe.throw(_("{0}: unknown task type {1}.").format(label, task.task_type))
		if is_activity(task.task_type):
			_validate_activity(task, label)
			continue
		if doc.runtime == "activity":
			frappe.throw(_("{0}: an activity lesson can only hold activities, not code tasks.").format(label))

		tests = _parse(task.tests, _("{0}: tests").format(label), default=None)
		if not isinstance(tests, list) or not tests or not all(isinstance(t, dict) and t.get("label") for t in tests):
			frappe.throw(_("{0}: tests must be a JSON list with at least one test, each with a label.").format(label))

		if uses_json_code(doc.runtime):
			_expect_json_object(task.solution, _("{0}: solution").format(label), allow_blank=True)


def _validate_activity(task, label: str) -> None:
	"""An activity needs a spec the public view can be made from, and a canonical answer. (The full schema check, with
	unreachable nodes, impossible goals and so on, is `npm run verify-lessons`.)"""
	spec = _parse(task.spec, _("{0}: spec").format(label), default=None)
	if not isinstance(spec, dict):
		frappe.throw(_("{0}: an activity needs a spec (a JSON object).").format(label))
	try:
		public_spec(task.task_type, spec)
	except (KeyError, TypeError, ValueError, AttributeError):
		frappe.throw(_("{0}: the spec does not fit the task type {1}.").format(label, task.task_type))
	answer = _parse(task.solution, _("{0}: solution").format(label), default=None)
	if not isinstance(answer, dict):
		frappe.throw(_("{0}: an activity needs a solution (the correct answer as a JSON object).").format(label))
	task.tests = "[]"


def _parse(text, what, default):
	try:
		return loads(text, default)
	except ValueError:
		frappe.throw(_("{0} is not valid JSON.").format(what))


def _expect_json_object(text, what, allow_blank):
	if not (text or "").strip():
		if allow_blank:
			return
		frappe.throw(_("{0} is required.").format(what))
	value = _parse(text, what, None)
	if not isinstance(value, dict):
		frappe.throw(_("{0} must be a JSON object like {{\"html\": \"\", \"css\": \"\", \"js\": \"\"}}.").format(what))


SQL_WRITE = re.compile(r"\b(insert|update|delete|create|drop|alter|replace)\b", re.I)


def sql_replay(solution) -> str | None:
	"""The part of a SQL task's solution that changes the database, or None for a plain SELECT.

	The browser replays earlier tasks' solutions before checking a SQL task, so a task that
	changes data has to be replayable. See api.get_lesson for when this is sent.
	"""
	if isinstance(solution, str) and SQL_WRITE.search(solution):
		return solution
	return None
