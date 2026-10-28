"""Final tests for the courses that ship with one: a mixed bank of multiple choice, code and trace-table questions.

`data/final_tests/<course>.json` describes a test. `spec_problems` checks it against the lesson files (plain Python, no site
needed). `create_final_test` makes a **Draft** Lab Test for a teacher from it, so the teacher can open it in the test builder,
choose classes and a schedule, and publish. Nothing is published or linked to a course unless `link_course` is asked for.
"""

import json
from datetime import timedelta
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data" / "final_tests"
ITEM_CODE = "Code task"
ITEM_MCQ = "Multiple choice"


def read_specs(directory: Path | None = None) -> list[dict]:
	return [json.loads(f.read_text(encoding="utf-8")) for f in sorted((directory or DATA_DIR).glob("*.json"))]


def spec_problems(spec: dict, lessons: list[dict]) -> list[str]:
	"""What is wrong with one final-test spec, given the lesson files (as loaded dictionaries)."""
	problems = []
	course = spec.get("course")
	by_id = {lesson["id"]: lesson for lesson in lessons}
	course_lessons = {lesson["id"] for lesson in lessons if lesson.get("course") == course}
	if not course_lessons:
		problems.append(f"{course}: no lessons belong to this course")
	for key in ("title", "duration_minutes", "pass_percentage", "items"):
		if not spec.get(key):
			problems.append(f"{course}: missing {key}")
	kinds = set()
	seen = set()
	for number, item in enumerate(spec.get("items") or [], start=1):
		where = f"{course} item {number}"
		if not 0 < float(item.get("marks") or 0) <= 1000:
			problems.append(f"{where}: marks must be more than 0")
		if item.get("item_type") == ITEM_MCQ:
			options = item.get("options") or []
			if not item.get("question") or not 2 <= len(options) <= 8 or not isinstance(item.get("correct_option"), int) or not 0 <= item["correct_option"] < len(options):
				problems.append(f"{where}: a multiple choice item needs a question, 2 to 8 options and a valid correct_option")
			if not item.get("explanation"):
				problems.append(f"{where}: add an explanation")
			kinds.add("mcq")
		elif item.get("item_type") == ITEM_CODE:
			lesson, task_id = item.get("lesson"), item.get("task_id")
			if lesson not in course_lessons:
				problems.append(f"{where}: lesson {lesson} is not a lesson of {course}")
				continue
			task = next((t for t in by_id[lesson]["tasks"] if t["id"] == task_id), None)
			if task is None:
				problems.append(f"{where}: lesson {lesson} has no task {task_id}")
				continue
			if (lesson, task_id) in seen:
				problems.append(f"{where}: {lesson}/{task_id} is used twice")
			seen.add((lesson, task_id))
			kinds.add(task.get("type") or "code")
		else:
			problems.append(f"{where}: unknown item_type {item.get('item_type')}")
	# Python banks also hold trace tables; the SQL banks mix multiple choice, code and a typed "predict the rows" answer.
	for needed in ("mcq", "code", "trace_table" if str(course).startswith("python") else "fillblanks"):
		if needed not in kinds:
			problems.append(f"{course}: the bank has no {needed} question (a final test mixes multiple choice, code and {'trace tables' if needed == 'trace_table' else 'typed answers'})")
	return problems


def create_final_test(spec: dict, teacher: str, classes: list[str] | None = None, link_course: bool = False) -> str:
	"""A Draft test for `teacher` from the spec (once per teacher and title). Returns its name."""
	import frappe
	from frappe.utils import add_to_date, now_datetime

	existing = frappe.db.get_value("Lab Test", {"title": spec["title"], "teacher": teacher})
	if existing:
		name = existing
	else:
		now = now_datetime()
		items = []
		for item in spec["items"]:
			row = {k: item.get(k) for k in ("item_type", "marks", "explanation")}
			if item["item_type"] == ITEM_MCQ:
				row.update(question=item["question"], options=json.dumps(item["options"]), correct_option=item["correct_option"])
			else:
				row.update(lesson=item["lesson"], task_id=item["task_id"])
			items.append(row)
		doc = frappe.get_doc(
			{
				"doctype": "Lab Test", "title": spec["title"], "teacher": teacher, "course": spec["course"], "is_published": 0,
				"start_datetime": add_to_date(now, days=7), "end_datetime": add_to_date(now, days=7) + timedelta(days=30),
				"duration_minutes": spec["duration_minutes"], "pass_percentage": spec["pass_percentage"],
				"instructions": spec.get("instructions") or "", "results_release": "After test window closes",
				"allow_hints": 0, "allow_check_during_test": 1,
				"classes": [{"lab_class": c} for c in classes or []], "items": items,
			}
		).insert(ignore_permissions=True)
		name = doc.name
	if link_course:
		frappe.db.set_value("Lab Course", spec["course"], "final_test", name)
	return name
