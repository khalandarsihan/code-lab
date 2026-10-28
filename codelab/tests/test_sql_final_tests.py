"""The SQL final-test specs (pure Python, no site needed): every item points at a real task of that course."""

import json
import unittest
from pathlib import Path

from codelab.final_tests import read_specs, spec_problems
from codelab.paths import path_problems

ROOT = Path(__file__).resolve().parents[2]
LESSONS = [json.loads(f.read_text(encoding="utf-8")) for f in sorted((ROOT / "frontend" / "src" / "lessons").glob("*.json"))]
COURSES = json.loads((ROOT / "codelab" / "data" / "courses.json").read_text(encoding="utf-8"))
SQL_COURSES = ("sql-intermediate", "sql-advanced")


class TestSqlFinalTests(unittest.TestCase):
	def specs(self):
		return [s for s in read_specs() if s["course"].startswith("sql")]

	def test_both_courses_have_a_valid_final_test(self):
		self.assertEqual(sorted(s["course"] for s in self.specs()), sorted(SQL_COURSES))
		for spec in self.specs():
			self.assertEqual(spec_problems(spec, LESSONS), [], spec["course"])
			self.assertEqual(sum(1 for i in spec["items"] if i["item_type"] == "Multiple choice"), 4)

	def test_code_items_are_sql_tasks_of_the_course(self):
		for spec in self.specs():
			for item in (i for i in spec["items"] if i["item_type"] == "Code task"):
				lesson = next(x for x in LESSONS if x["id"] == item["lesson"])
				self.assertEqual((lesson["course"], lesson["runtime"]), (spec["course"], "sql"))

	def test_the_sql_path_is_complete_and_ordered(self):
		sql = [c for c in COURSES if c.get("path") == "sql"]
		self.assertEqual({c["level"]: c["slug"] for c in sql}, {"beginner": "sql-fundamentals", "intermediate": "sql-intermediate", "advanced": "sql-advanced"})
		for course in sql:
			self.assertEqual(path_problems(course, COURSES), [])


if __name__ == "__main__":
	unittest.main()
