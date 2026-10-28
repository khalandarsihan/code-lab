"""Final-test specs, path metadata in the lesson files and hidden-test rules for the Python courses (pure Python, no site needed)."""

import json
import unittest
from pathlib import Path

from codelab.final_tests import read_specs, spec_problems
from codelab.paths import path_problems

ROOT = Path(__file__).resolve().parents[2]
LESSONS = [json.loads(f.read_text(encoding="utf-8")) for f in sorted((ROOT / "frontend" / "src" / "lessons").glob("*.json"))]
COURSES = json.loads((ROOT / "codelab" / "data" / "courses.json").read_text(encoding="utf-8"))
PY_COURSES = ("python-intermediate", "python-advanced")
SQL_COURSES = ("sql-intermediate", "sql-advanced")
WEB_COURSES = ("web-intermediate", "web-advanced")  # Job 9b: no trace tables, so their specs list their own "kinds"
PY_KEYS = {"label", "hint", "stdin", "stdoutEquals", "stdoutIncludes", "stdoutMatches", "minLines", "assert", "sourceIncludes"}


class TestFinalTests(unittest.TestCase):
	def test_every_new_course_has_a_valid_mixed_final_test(self):
		specs = read_specs()
		self.assertEqual(sorted(s["course"] for s in specs), sorted(PY_COURSES + WEB_COURSES + SQL_COURSES))
		for spec in specs:
			self.assertEqual(spec_problems(spec, LESSONS), [], spec["course"])

	def test_problems_are_reported(self):
		spec = {"course": "python-intermediate", "title": "t", "duration_minutes": 10, "pass_percentage": 50,
			"items": [{"item_type": "Code task", "marks": 1, "lesson": "pyi-functions", "task_id": "nope"}]}  # fmt: skip
		problems = spec_problems(spec, LESSONS)
		self.assertTrue(any("no task nope" in p for p in problems))
		self.assertTrue(any("no mcq question" in p for p in problems))


class TestPythonCourses(unittest.TestCase):
	def lessons(self, course):
		return [x for x in LESSONS if x.get("course") == course]

	def test_course_sizes_and_path_metadata(self):
		for course in PY_COURSES:
			lessons = self.lessons(course)
			self.assertTrue(8 <= len(lessons) <= 10, course)
			for lesson in lessons:
				self.assertTrue(4 <= len(lesson["tasks"]) <= 6, lesson["id"])
				self.assertTrue(lesson.get("learning_objectives"), lesson["id"])
				self.assertTrue(lesson["ar"]["title"], lesson["id"])
			spec = next(c for c in COURSES if c["slug"] == course)
			self.assertEqual(path_problems(spec, COURSES), [])
			self.assertEqual(spec["path"], "python")
			self.assertTrue(spec["ar"]["title"] and spec["ar"]["description"])
		levels = {c["level"]: c["slug"] for c in COURSES if c.get("path") == "python"}
		self.assertEqual(levels, {"beginner": "python-basics", "intermediate": "python-intermediate", "advanced": "python-advanced"})

	def test_beginner_lessons_are_unchanged_by_the_path(self):
		for lesson in self.lessons("python-basics"):
			self.assertNotIn("path", lesson)

	def test_every_code_task_has_tests_with_hints_and_no_unknown_keys(self):
		for course in PY_COURSES:
			for lesson in self.lessons(course):
				for task in lesson["tasks"]:
					if task.get("type"):
						continue
					self.assertGreaterEqual(len(task["hints"]), 2, f"{lesson['id']}/{task['id']}")
					for test in task["tests"]:
						self.assertLessEqual(set(test), PY_KEYS)
						self.assertTrue(test.get("hint"), f"{lesson['id']}/{task['id']}: {test['label']}")

	def test_hidden_rules_no_solution_or_answers_in_the_public_task_data(self):
		# What a Frappe student's page gets for an activity is public_spec(); the typed answers and explanations must not be in it.
		from codelab.taskspec import public_spec

		for course in PY_COURSES:
			for lesson in self.lessons(course):
				for task in lesson["tasks"]:
					if not task.get("type"):
						continue
					pub = json.dumps(public_spec(task["type"], task["spec"]))
					if task["type"] == "mcq":
						self.assertNotIn("correct", pub)
						self.assertNotIn(task["spec"]["explanation"], pub)
					if task["type"] == "fillblanks":
						for blank in task["spec"]["blanks"].values():
							if "options" not in blank:
								for answer in blank["answers"]:
									self.assertNotIn(json.dumps(answer)[1:-1], pub)

	def test_lessons_never_depend_on_the_clock_the_network_or_unseeded_random(self):
		bad = ("datetime.now", "date.today", ".today()", "time.time", "urllib", "requests", "socket")
		for course in PY_COURSES:
			for lesson in self.lessons(course):
				code = lesson["starter"] + "".join(t["solution"] for t in lesson["tasks"] if isinstance(t.get("solution"), str))
				for word in bad:
					self.assertNotIn(word, code, lesson["id"])
				if "random." in code:
					self.assertIn("random.seed(", code, lesson["id"])


if __name__ == "__main__":
	unittest.main()


class TestWebCourses(unittest.TestCase):
	def test_the_web_path_is_consistent(self):
		for course in ("html-css-basics",) + WEB_COURSES:
			spec = next(c for c in COURSES if c["slug"] == course)
			self.assertEqual(spec["path"], "web")
			self.assertEqual(path_problems(spec, COURSES), [])

	def test_web_final_tests_list_their_kinds_and_total_28_marks(self):
		for spec in read_specs():
			if spec["course"] in WEB_COURSES:
				self.assertEqual(spec["kinds"], ["mcq", "code"])
				self.assertEqual(sum(i["marks"] for i in spec["items"]), 28)
