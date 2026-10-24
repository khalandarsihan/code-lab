"""Import the lesson JSON files into Lab Track / Lab Lesson / Lab Task.

Safe to run again and again:
* keyed by lesson id, so existing lessons are updated in place and attempts/progress are never touched;
* a lesson that disappeared from the JSON is deleted only when it was created by an import and
  nobody has attempted it; otherwise it is left alone and reported;
* all-or-nothing: one bad file rolls the whole import back.
"""

import json
import re
from pathlib import Path

import frappe
from frappe import _

from codelab.lessons import dumps, encode_code, normalize_skills

SAVEPOINT = "codelab_import_lessons"


def lesson_dir(path: str | None = None) -> Path:
	"""Where the lesson files are read from.

	An explicit path wins. Otherwise: `frontend/src/lessons` when the app was installed from a
	checkout (the source of truth), else `codelab/lesson_data`, which `npm run build:frappe` copies.
	"""
	if path:
		return Path(path)
	app_root = Path(frappe.get_app_path("codelab"))
	for candidate in (app_root.parent / "frontend" / "src" / "lessons", app_root / "lesson_data"):
		if candidate.is_dir() and any(candidate.glob("*.json")):
			return candidate
	frappe.throw(
		_("No lesson files found. Expected frontend/src/lessons or codelab/lesson_data (run `npm run build:frappe` in frontend/)."),
		frappe.DoesNotExistError,
	)


def read_lessons(path: str | None = None) -> list[dict]:
	lessons = []
	seen = set()
	for file in sorted(lesson_dir(path).glob("*.json")):
		try:
			data = json.loads(file.read_text(encoding="utf-8"))
		except ValueError as e:
			frappe.throw(_("{0} is not valid JSON: {1}").format(file.name, e))
		for key in ("id", "track", "runtime", "title", "tasks"):
			if key not in data:
				frappe.throw(_("{0}: missing \"{1}\".").format(file.name, key))
		if data["id"] in seen:
			frappe.throw(_("{0}: lesson id {1} is used by another file.").format(file.name, data["id"]))
		seen.add(data["id"])
		lessons.append(data)
	return lessons


def slugify(title: str) -> str:
	return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or "track"


def lesson_values(data: dict, sequence: int, track: str) -> dict:
	"""Lesson JSON -> field values of a Lab Lesson (content only; is_published is not part of it)."""
	runtime = data["runtime"]
	return {
		"lesson_id": data["id"],
		"track": track,
		"title": data["title"],
		"grade": data.get("grade") or 0,
		"runtime": runtime,
		"database": data.get("database") or "",
		"sequence": sequence,
		"story": data.get("story") or "",
		"starter": encode_code(runtime, data.get("starter")),
		"skills": normalize_skills(data.get("skills")),
		"imported": 1,
		"tasks": [
			{
				"task_id": t["id"],
				"sequence": i,
				"instruction": t["instruction"],
				"example": t.get("example") or "",
				"hints": dumps(t.get("hints") or []),
				"starter": encode_code(runtime, t.get("starter")) if t.get("starter") else "",
				"solution": encode_code(runtime, t.get("solution")),
				"tests": dumps(t.get("tests") or []),
				"skills": normalize_skills(t.get("skills")),
			}
			for i, t in enumerate(data["tasks"], start=1)
		],
	}


TASK_FIELDS = ("task_id", "sequence", "instruction", "example", "hints", "starter", "solution", "tests", "skills")
LESSON_FIELDS = ("track", "title", "grade", "runtime", "database", "sequence", "story", "starter", "skills", "imported")


def _differs(doc, values: dict) -> bool:
	for field in LESSON_FIELDS:
		if (doc.get(field) or "") != (values[field] or ""):
			return True
	if len(doc.tasks) != len(values["tasks"]):
		return True
	for row, new in zip(doc.tasks, values["tasks"], strict=True):
		if any((row.get(f) or "") != (new[f] or "") for f in TASK_FIELDS):
			return True
	return False


def _has_attempts(lesson_id: str) -> bool:
	return bool(
		frappe.db.exists("Lab Task Attempt", {"lesson": lesson_id})
		or frappe.db.exists("Lab Task Progress", {"lesson": lesson_id})
	)


def import_lessons(path: str | None = None) -> dict:
	"""Create or update lessons from the JSON files. Returns what happened, by lesson id."""
	lessons = read_lessons(path)
	result = {"created": [], "updated": [], "unchanged": [], "removed": [], "kept_with_attempts": [], "tracks": []}

	frappe.db.savepoint(SAVEPOINT)
	try:
		track_slugs = _import_tracks(lessons, result)
		per_track = {}
		for data in lessons:
			per_track[data["track"]] = per_track.get(data["track"], 0) + 1
			values = lesson_values(data, per_track[data["track"]], track_slugs[data["track"]])
			_import_lesson(values, result)
		_remove_missing_lessons({d["id"] for d in lessons}, result)
	except Exception:
		frappe.db.rollback(save_point=SAVEPOINT)
		raise
	return result


def _import_tracks(lessons: list[dict], result: dict) -> dict[str, str]:
	slugs = {}
	for sequence, title in enumerate(dict.fromkeys(d["track"] for d in lessons), start=1):
		slug = slugify(title)
		slugs[title] = slug
		if frappe.db.exists("Lab Track", slug):
			track = frappe.get_doc("Lab Track", slug)
			if (track.title, track.sequence) != (title, sequence):
				track.update({"title": title, "sequence": sequence})
				track.save(ignore_permissions=True)
		else:
			frappe.get_doc({"doctype": "Lab Track", "title": title, "slug": slug, "sequence": sequence}).insert(
				ignore_permissions=True
			)
		result["tracks"].append(slug)
	return slugs


def _import_lesson(values: dict, result: dict) -> None:
	lesson_id = values["lesson_id"]
	if not frappe.db.exists("Lab Lesson", lesson_id):
		frappe.get_doc({"doctype": "Lab Lesson", "is_published": 1, **values}).insert(ignore_permissions=True)
		result["created"].append(lesson_id)
		return

	doc = frappe.get_doc("Lab Lesson", lesson_id)
	if not _differs(doc, values):
		result["unchanged"].append(lesson_id)
		return
	# is_published is left as the admin set it.
	content = {k: v for k, v in values.items() if k != "tasks"}
	doc.update(content)
	doc.set("tasks", [])
	for task in values["tasks"]:
		doc.append("tasks", task)
	doc.save(ignore_permissions=True)
	result["updated"].append(lesson_id)


def _remove_missing_lessons(present: set[str], result: dict) -> None:
	for lesson_id in frappe.get_all("Lab Lesson", filters={"imported": 1}, pluck="name"):
		if lesson_id in present:
			continue
		if _has_attempts(lesson_id):
			result["kept_with_attempts"].append(lesson_id)
		else:
			frappe.delete_doc("Lab Lesson", lesson_id, ignore_permissions=True)
			result["removed"].append(lesson_id)
