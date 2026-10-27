"""The SQL final tests: the data file only (no site needed). Every referenced lesson and task exists, every answer is valid."""

import json
import unittest
from pathlib import Path

from codelab.sql_final_tests import definitions, items_for

ROOT = Path(__file__).resolve().parents[2]
LESSONS = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in (ROOT / "frontend" / "src" / "lessons").glob("*.json")}
LESSON_BY_ID = {v["id"]: v for v in LESSONS.values()}
COURSES = {c["slug"]: c for c in json.loads((ROOT / "codelab" / "data" / "courses.json").read_text(encoding="utf-8"))}


class TestSqlFinalTests(unittest.TestCase):
	def test_both_courses_have_a_final_test_definition(self):
		self.assertEqual(set(definitions()), {"sql-intermediate", "sql-advanced"})
		self.assertTrue(set(definitions()) <= set(COURSES))

	def test_every_code_task_is_a_real_sql_code_task_of_that_course(self):
		for course, d in definitions().items():
			for lesson_id, task_id, marks in d["code"]:
				lesson = LESSON_BY_ID[lesson_id]
				self.assertEqual(lesson["course"], course)
				self.assertEqual(lesson["runtime"], "sql")
				task = next(t for t in lesson["tasks"] if t["id"] == task_id)
				self.assertNotIn("type", task, f"{lesson_id}/{task_id} must be a code task")
				self.assertGreater(marks, 0)

	def test_multiple_choice_questions_are_valid(self):
		for d in definitions().values():
			self.assertEqual(len(d["mcq"]), 4)
			for q in d["mcq"]:
				self.assertTrue(2 <= len(q["options"]) <= 6)
				self.assertTrue(0 <= q["correct"] < len(q["options"]))
				self.assertEqual(len(set(q["options"])), len(q["options"]))

	def test_items_have_marks_and_no_duplicates(self):
		for d in definitions().values():
			items = items_for(d)
			self.assertEqual(len(items), 9)
			code = [(i["lesson"], i["task_id"]) for i in items if i["item_type"] == "Code task"]
			self.assertEqual(len(code), len(set(code)))
			self.assertEqual(sum(i["marks"] for i in items), 4 + 15)


if __name__ == "__main__":
	unittest.main()
