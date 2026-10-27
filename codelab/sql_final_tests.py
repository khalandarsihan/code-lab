"""Final tests for the SQL Intermediate and Advanced courses, so their certificates can be issued.

The questions live in `data/sql_final_tests.json` (four multiple-choice questions and five tasks taken from the lessons). A final test
is a normal Lab Test owned by a teacher and given to classes, so it is made for a teacher you name; nothing here runs on install.

Run: bench --site <site> execute codelab.sql_final_tests.ensure --kwargs '{"teacher": "teacher@example.com", "class_titles": ["Grade 10"]}'

Safe to run twice: a test with the same title for the same teacher is kept as it is. It also switches certificates on for the course
(pass percentage from the file) and sets the course's final test. Code items are marked by the marker, so the marker must be deployed.
"""

import json
from pathlib import Path

DATA = Path(__file__).parent / "data" / "sql_final_tests.json"


def definitions() -> dict:
	return json.loads(DATA.read_text(encoding="utf-8"))


def items_for(definition: dict) -> list[dict]:
	"""The Lab Test Item rows for one course: multiple choice first, then the code tasks."""
	items = [
		{
			"item_type": "Multiple choice", "marks": 1, "question": q["question"], "options": json.dumps(q["options"]),
			"correct_option": q["correct"], "explanation": q.get("explanation", ""),
		}
		for q in definition["mcq"]
	]
	items += [{"item_type": "Code task", "marks": marks, "lesson": lesson, "task_id": task} for lesson, task, marks in definition["code"]]
	return items


def ensure(teacher: str, class_titles: list[str] | None = None) -> dict:
	import frappe
	from frappe.utils import add_to_date, now_datetime

	made = {}
	classes = [
		name for title in (class_titles or []) if (name := frappe.db.get_value("Lab Class", {"title": title, "teacher": teacher}))
	]
	for course, definition in definitions().items():
		if not frappe.db.exists("Lab Course", course):
			frappe.throw(f"The course {course} does not exist yet: import the lessons first.")
		test = frappe.db.get_value("Lab Test", {"title": definition["title"], "teacher": teacher})
		if not test:
			now = now_datetime()
			doc = frappe.get_doc(
				{
					"doctype": "Lab Test", "title": definition["title"], "teacher": teacher, "course": course,
					"start_datetime": add_to_date(now, minutes=-10), "end_datetime": add_to_date(now, days=365),
					"duration_minutes": definition["duration_minutes"], "results_release": "Immediately after submit",
					"pass_percentage": definition["pass_percentage"], "is_published": 1,
					"classes": [{"lab_class": c} for c in classes], "items": items_for(definition),
				}
			).insert(ignore_permissions=True)
			test = doc.name
		frappe.db.set_value("Lab Course", course, {"certificate_enabled": 1, "final_test": test, "certificate_pass_percentage": definition["pass_percentage"]})
		made[course] = test
	return made
