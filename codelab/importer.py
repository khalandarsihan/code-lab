"""Import the lesson JSON files into Lab Track / Lab Lesson / Lab Task.

Safe to run again and again:
* keyed by lesson id, so existing lessons are updated in place and attempts/progress are never touched;
* a lesson that disappeared from the JSON is deleted only when it was created by an import and
  nobody has attempted it; otherwise it is left alone and reported;
* all-or-nothing: one bad file rolls the whole import back.
"""

import json
from pathlib import Path

import frappe
from frappe import _

from codelab.courses import course_for_track, default_courses, ensure_course
from codelab.lessons import (
	SLUG_PATTERN,
	clean_list,
	dumps,
	encode_code,
	encode_solution,
	normalize_skills,
	slugify,
)
from codelab.taskspec import CODE, is_activity
from codelab.translations_util import dump_for_import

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
		course = data.get("course")
		if course is not None and not (isinstance(course, str) and SLUG_PATTERN.match(course)):
			frappe.throw(_("{0}: \"course\" must be a course slug such as python-basics.").format(file.name))
		lessons.append(data)
	return lessons


def lesson_values(data: dict, sequence: int, track: str, course: str | None = None, sequence_in_course: int = 0) -> dict:
	"""Lesson JSON -> field values of a Lab Lesson (content only; is_published is not part of it)."""
	runtime = data["runtime"]
	return {
		"lesson_id": data["id"],
		"track": track,
		"course": course,
		"sequence_in_course": sequence_in_course,
		"title": data["title"],
		"grade": data.get("grade") or 0,
		"runtime": runtime,
		"database": data.get("database") or "",
		"sequence": sequence,
		"story": data.get("story") or "",
		"starter": encode_code(runtime, data.get("starter")),
		"skills": normalize_skills(data.get("skills")),
		"teacher_review_recommended": 1 if data.get("teacher_review_recommended") is True else 0,
		"support_note": data.get("support_note") or "",
		"curriculum_tags": clean_list(data.get("curriculum_tags")),
		"learning_objectives": clean_list(data.get("learning_objectives")),
		"imported": 1,
		"translations": dump_for_import(data, ("title", "story", "support_note")),
		"tasks": [
			{
				"task_id": t["id"],
				"sequence": i,
				"task_type": t.get("type") or CODE,
				"instruction": t["instruction"],
				"example": t.get("example") or "",
				"hints": dumps(t.get("hints") or []),
				"starter": encode_code(runtime, t.get("starter")) if t.get("starter") else "",
				"solution": encode_solution(runtime, t.get("type"), t.get("solution")),
				"tests": dumps(t.get("tests") or []),
				"spec": dumps(t["spec"]) if is_activity(t.get("type")) else "",
				"skills": normalize_skills(t.get("skills")),
				"translations": dump_for_import(t, ("instruction", "hints")),
			}
			for i, t in enumerate(data["tasks"], start=1)
		],
	}


TASK_FIELDS = ("task_id", "sequence", "task_type", "instruction", "example", "hints", "starter", "solution", "tests", "spec", "skills", "translations")
LESSON_FIELDS = ("track", "course", "sequence_in_course", "title", "grade", "runtime", "database", "sequence", "story", "starter", "skills", "teacher_review_recommended", "support_note", "curriculum_tags", "learning_objectives", "imported", "translations")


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
	result = {
		"created": [], "updated": [], "unchanged": [], "removed": [], "kept_with_attempts": [],
		"tracks": [], "courses": [],
	}  # fmt: skip

	frappe.db.savepoint(SAVEPOINT)
	try:
		track_slugs = _import_tracks(lessons, result)
		per_track = {}
		per_course = {}
		for data in lessons:
			per_track[data["track"]] = per_track.get(data["track"], 0) + 1
			track = track_slugs[data["track"]]
			course, explicit = _resolve_course(data, track, data["track"], list(track_slugs).index(data["track"]) + 1)
			if course not in result["courses"]:
				result["courses"].append(course)
			per_course[course] = per_course.get(course, 0) + 1
			values = lesson_values(data, per_track[data["track"]], track, course, per_course[course])
			_import_lesson(values, result, explicit_course=explicit)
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


def _resolve_course(data: dict, track_slug: str, track_title: str, track_sequence: int) -> tuple[str, bool]:
	"""(course slug, whether the lesson file named it). Without "course", the track decides."""
	explicit = data.get("course")
	if explicit:
		built_in = next((c for c in default_courses() if c["slug"] == explicit), None)
		if frappe.db.exists("Lab Course", explicit):
			if built_in:
				ensure_course(built_in)  # an existing course is not changed; missing translations are added
			return explicit, True
		if built_in:
			return ensure_course(built_in), True
		frappe.throw(
			_("Lesson {0}: course \"{1}\" does not exist. Create it in Lab Course first.").format(data["id"], explicit)
		)
	return course_for_track(track_slug, track_title, track_sequence), False


def _import_lesson(values: dict, result: dict, explicit_course: bool = True) -> None:
	lesson_id = values["lesson_id"]
	if not frappe.db.exists("Lab Lesson", lesson_id):
		frappe.get_doc({"doctype": "Lab Lesson", "is_published": 1, **values}).insert(ignore_permissions=True)
		result["created"].append(lesson_id)
		return

	doc = frappe.get_doc("Lab Lesson", lesson_id)
	if not explicit_course and doc.course:
		# The file does not name a course, so a course an admin chose in the desk stays.
		values["course"], values["sequence_in_course"] = doc.course, doc.sequence_in_course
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
