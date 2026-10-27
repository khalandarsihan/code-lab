"""Final tests for the courses that ship one, as data (`data/final_tests.json`) plus a command that creates them.

A *final test* is a normal timed `Lab Test` that a teacher owns and gives to classes; a course's certificate needs it
(`Lab Course.final_test`). The questions cannot be created without a teacher and classes, so the repository ships the
**questions** and `codelab-create-final-tests` makes the test for a named teacher. Everything that does not touch the database
(`load`, `problems`) is plain Python so it is tested without a bench.

Safe to run again: a test with the same title and teacher is never changed, and a course that already has a final test keeps it.
"""

import json
from pathlib import Path

from codelab.constants import MAX_MCQ_OPTIONS, MAX_TEST_ITEMS

DATA_FILE = Path(__file__).parent / "data" / "final_tests.json"
RELEASE = "Immediately after submit"


def load() -> list[dict]:
	return json.loads(DATA_FILE.read_text(encoding="utf-8"))["tests"]


def problems(tests: list[dict], course_slugs: set[str], lesson_tasks: dict[str, set[str]]) -> list[str]:
	"""What is wrong with the shipped tests. `lesson_tasks` maps a lesson id to its task ids. [] means all good."""
	out = []
	seen_courses = set()
	for t in tests:
		where = t.get("course", "?")
		if t.get("course") not in course_slugs:
			out.append(f"{where}: no such course")
		if t.get("course") in seen_courses:
			out.append(f"{where}: two final tests for one course")
		seen_courses.add(t.get("course"))
		if not (t.get("title") or "").strip():
			out.append(f"{where}: no title")
		if not 1 <= int(t.get("duration_minutes") or 0) <= 600:
			out.append(f"{where}: duration must be 1 to 600 minutes")
		if not 0 <= float(t.get("pass_percentage", -1)) <= 100:
			out.append(f"{where}: pass_percentage must be 0 to 100")
		items = t.get("items") or []
		if not 1 <= len(items) <= MAX_TEST_ITEMS:
			out.append(f"{where}: needs 1 to {MAX_TEST_ITEMS} items")
		seen_tasks = set()
		for n, item in enumerate(items, start=1):
			at = f"{where} item {n}"
			if not 0 < float(item.get("marks") or 0) <= 1000:
				out.append(f"{at}: marks must be more than 0")
			if item.get("type") == "mcq":
				opts = item.get("options")
				if not (isinstance(opts, list) and all(isinstance(o, str) and o.strip() for o in opts) and 2 <= len(opts) <= MAX_MCQ_OPTIONS):
					out.append(f"{at}: options must be {2} to {MAX_MCQ_OPTIONS} non-empty texts")
				elif len(set(opts)) != len(opts):
					out.append(f"{at}: two options are the same")
				elif not isinstance(item.get("correct_option"), int) or not 0 <= item["correct_option"] < len(opts):
					out.append(f"{at}: correct_option is not one of the options")
				if not (item.get("question") or "").strip():
					out.append(f"{at}: no question")
			elif item.get("type") == "code":
				key = (item.get("lesson"), item.get("task"))
				if item.get("lesson") not in lesson_tasks:
					out.append(f"{at}: no lesson {item.get('lesson')}")
				elif item.get("task") not in lesson_tasks[item["lesson"]]:
					out.append(f"{at}: lesson {item['lesson']} has no task {item.get('task')}")
				elif lesson_tasks[item["lesson"]] and key in seen_tasks:
					out.append(f"{at}: task used twice")
				seen_tasks.add(key)
			else:
				out.append(f"{at}: unknown type {item.get('type')!r}")
	return out


def item_rows(test: dict) -> list[dict]:
	"""The `Lab Test Item` rows for a shipped test."""
	rows = []
	for item in test["items"]:
		if item["type"] == "mcq":
			rows.append(
				{
					"item_type": "Multiple choice",
					"marks": item["marks"],
					"question": item["question"],
					"options": json.dumps(item["options"], ensure_ascii=False),
					"correct_option": item["correct_option"],
					"explanation": item.get("explanation") or "",
				}
			)
		else:
			rows.append({"item_type": "Code task", "marks": item["marks"], "lesson": item["lesson"], "task_id": item["task"]})
	return rows


def create_final_tests(teacher: str, classes=(), start=None, end=None, publish=False, enable_certificates=False, only=None) -> dict:
	"""Create the missing final tests for `teacher` and link them to their courses. Returns what was created, kept and linked."""
	import frappe
	from frappe.utils import add_to_date, now_datetime

	result = {"created": [], "existing": [], "linked": [], "skipped": []}
	now = now_datetime()
	for spec in load():
		if only and spec["course"] not in only:
			continue
		if not frappe.db.exists("Lab Course", spec["course"]):
			result["skipped"].append(f"{spec['course']} (the course does not exist yet: import the lessons first)")
			continue
		name = frappe.db.get_value("Lab Test", {"title": spec["title"], "teacher": teacher})
		if name:
			result["existing"].append(name)
		else:
			doc = frappe.get_doc(
				{
					"doctype": "Lab Test",
					"title": spec["title"],
					"teacher": teacher,
					"course": spec["course"],
					"instructions": spec.get("instructions") or "",
					"start_datetime": start or now,
					"end_datetime": end or add_to_date(now, days=365),
					"duration_minutes": spec["duration_minutes"],
					"pass_percentage": spec["pass_percentage"],
					"results_release": RELEASE,
					"is_published": 1 if publish else 0,
					"classes": [{"lab_class": c} for c in classes],
					"items": item_rows(spec),
				}
			).insert(ignore_permissions=True)
			name = doc.name
			result["created"].append(name)
		current = frappe.db.get_value("Lab Course", spec["course"], "final_test")
		if not current:
			frappe.db.set_value("Lab Course", spec["course"], "final_test", name)
			result["linked"].append(spec["course"])
		if enable_certificates and not frappe.db.get_value("Lab Course", spec["course"], "certificate_enabled"):
			frappe.db.set_value("Lab Course", spec["course"], {"certificate_enabled": 1, "certificate_pass_percentage": spec["pass_percentage"]})
	return result
