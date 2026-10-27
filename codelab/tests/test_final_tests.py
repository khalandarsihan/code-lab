"""The shipped final tests are well formed and point at real courses, lessons and tasks: plain Python, no database.
Run with `python -m unittest codelab.tests.test_final_tests`."""

import json
import unittest
from pathlib import Path

from codelab import final_tests

ROOT = Path(__file__).resolve().parents[2]
COURSES = {c["slug"] for c in json.loads((ROOT / "codelab" / "data" / "courses.json").read_text(encoding="utf-8"))}


def lesson_tasks():
	out = {}
	for f in (ROOT / "frontend" / "src" / "lessons").glob("*.json"):
		data = json.loads(f.read_text(encoding="utf-8"))
		out[data["id"]] = {t["id"] for t in data["tasks"]}
	return out


class TestShippedFinalTests(unittest.TestCase):
	def test_the_two_web_courses_have_a_final_test(self):
		self.assertEqual({t["course"] for t in final_tests.load()}, {"web-intermediate", "web-advanced"})

	def test_all_good(self):
		self.assertEqual(final_tests.problems(final_tests.load(), COURSES, lesson_tasks()), [])

	def test_rows_match_the_doctype(self):
		for spec in final_tests.load():
			rows = final_tests.item_rows(spec)
			self.assertEqual(len(rows), len(spec["items"]))
			for row, item in zip(rows, spec["items"], strict=True):
				if item["type"] == "mcq":
					self.assertEqual(row["item_type"], "Multiple choice")
					opts = json.loads(row["options"])
					self.assertEqual(opts[row["correct_option"]], item["options"][item["correct_option"]])
				else:
					self.assertEqual((row["item_type"], row["lesson"], row["task_id"]), ("Code task", item["lesson"], item["task"]))

	def test_the_correct_answer_is_not_always_in_the_same_place(self):
		for spec in final_tests.load():
			places = {i["correct_option"] for i in spec["items"] if i["type"] == "mcq"}
			self.assertGreaterEqual(len(places), 3, spec["course"])

	def test_problems_are_found(self):
		good = final_tests.load()
		tasks = lesson_tasks()
		bad = json.loads(json.dumps(good))
		bad[0]["items"][0]["correct_option"] = 9
		bad[0]["items"][1]["options"] = ["only one"]
		bad[0]["items"][-1]["task"] = "nope"
		bad[1]["course"] = "no-such-course"
		found = "\n".join(final_tests.problems(bad, COURSES, tasks))
		self.assertIn("correct_option is not one of the options", found)
		self.assertIn("options must be", found)
		self.assertIn("has no task nope", found)
		self.assertIn("no such course", found)


if __name__ == "__main__":
	unittest.main()
