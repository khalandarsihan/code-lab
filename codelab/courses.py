"""Courses: the three built-in ones, and how lessons and tracks map onto them.

`data/courses.json` is the single source for the built-in courses. The React app's local/demo mode
reads the same file, and the Frappe side uses it to create courses (never to change ones that exist,
so what an admin edits in the desk stays edited).
"""

import json
from pathlib import Path

import frappe

from codelab.lessons import clean_list, slugify
from codelab.translations_util import dump_for_import

COURSES_FILE = Path(__file__).parent / "data" / "courses.json"


def default_courses() -> list[dict]:
	return json.loads(COURSES_FILE.read_text(encoding="utf-8"))


def default_course_for_track(track_slug: str) -> dict | None:
	"""The built-in course that a track slug maps to ("python" -> Python Basics), if there is one."""
	for course in default_courses():
		if track_slug in course.get("tracks", []):
			return course
	return None


def ensure_course(values: dict) -> str:
	"""Create the course if it does not exist yet; an existing course is left exactly as it is."""
	slug = values["slug"]
	translations = dump_for_import(values, ("title", "description"))
	extras = {k: clean_list(values.get(k)) for k in ("curriculum_tags", "learning_objectives") if clean_list(values.get(k))}
	if frappe.db.exists("Lab Course", slug):
		# Only translations, tags and objectives that are not there yet are added; everything else an admin edited stays.
		if translations and not frappe.db.get_value("Lab Course", slug, "translations"):
			frappe.db.set_value("Lab Course", slug, "translations", translations)
		for field, text in extras.items():
			if not frappe.db.get_value("Lab Course", slug, field):
				frappe.db.set_value("Lab Course", slug, field, text)
		return slug
	skip = ("tracks", "ar", "curriculum_tags", "learning_objectives", "teacher_review_recommended")
	meta = frappe.get_meta("Lab Course")
	# "path" and "level" (the learning-path grouping) are stored only once the DocType has those fields.
	fields = {k: v for k, v in values.items() if k not in skip and (k not in ("path", "level") or meta.has_field(k))}
	fields.update(extras)
	frappe.get_doc({"doctype": "Lab Course", "is_published": 1, "translations": translations, **fields}).insert(ignore_permissions=True)
	return slug


def course_for_track(track_slug: str, track_title: str | None = None, sequence: int = 0) -> str:
	"""The course slug for a track, creating the course if needed.

	Python, SQL and HTML/CSS map to their built-in courses. Any other track becomes a course of
	the same name (Category "Other"), so a track never leaves its lessons without a course.
	"""
	default = default_course_for_track(track_slug)
	if default:
		return ensure_course(default)
	slug = slugify(track_slug)
	return ensure_course(
		{
			"slug": slug,
			"title": track_title or track_slug,
			"description": "",
			"grade_band": "",
			"category": "Other",
			"icon": "book-open",
			"accent_color": "indigo",
			"estimated_hours": 0,
			"sequence": 100 + (sequence or 0),
		}
	)
