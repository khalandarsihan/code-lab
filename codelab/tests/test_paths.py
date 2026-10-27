"""Learning-path rules (pure Python, no site needed): ordering, neighbours, the checks, and the built-in courses file."""

import json
import unittest
from pathlib import Path

from codelab.paths import LEVELS, level_rank, levels_of, neighbours, path_problems

COURSES = json.loads((Path(__file__).parent.parent / "data" / "courses.json").read_text(encoding="utf-8"))


def c(slug, path=None, level=None, pre=None):
	return {"slug": slug, "path": path, "level": level, "recommended_prerequisite": pre}


class TestPathRules(unittest.TestCase):
	def test_level_order(self):
		self.assertEqual(sorted(["advanced", "beginner", "", "intermediate"], key=level_rank), ["beginner", "intermediate", "advanced", ""])
		self.assertEqual(LEVELS, ("beginner", "intermediate", "advanced"))

	def test_levels_and_neighbours(self):
		cs = [c("a", "p", "advanced"), c("b", "p", "beginner"), c("i", "p", "intermediate"), c("other")]
		self.assertEqual([x["slug"] for x in levels_of(cs, "p")], ["b", "i", "a"])
		self.assertEqual([x and x["slug"] for x in neighbours(cs, "i")], ["b", "a"])
		self.assertEqual([x and x["slug"] for x in neighbours(cs, "b")], [None, "i"])
		self.assertEqual(neighbours(cs, "other"), (None, None))
		self.assertEqual(neighbours(cs, "missing"), (None, None))

	def test_problems(self):
		self.assertEqual(path_problems(c("x"), [c("x")]), [])
		self.assertTrue(path_problems(c("x", None, "beginner"), [c("x")]))
		self.assertTrue(path_problems(c("x", "p", "expert"), [c("x")]))
		self.assertTrue(path_problems(c("b2", "p", "beginner"), [c("b", "p", "beginner"), c("b2", "p", "beginner")]))
		self.assertTrue(path_problems(c("x", "p", "beginner", "x"), [c("x")]))
		self.assertTrue(path_problems(c("x", "p", "intermediate", "gone"), [c("x")]))
		other_path = [c("o", "q", "beginner"), c("x", "p", "intermediate", "o")]
		self.assertTrue(path_problems(other_path[1], other_path))
		same_level = [c("o", "p", "intermediate"), c("x", "p", "advanced", "o")]
		self.assertEqual(path_problems(same_level[1], same_level), [])
		wrong_way = [c("o", "p", "advanced"), c("x", "p", "beginner", "o")]
		self.assertTrue(path_problems(wrong_way[1], wrong_way))

	def test_built_in_courses_have_valid_paths_and_python_basics_is_the_beginner_level(self):
		for course in COURSES:
			self.assertEqual(path_problems(course, COURSES), [], course["slug"])
		basics = next(x for x in COURSES if x["slug"] == "python-basics")
		self.assertEqual((basics["path"], basics["level"]), ("python", "beginner"))
		self.assertEqual(sum(1 for x in COURSES if x.get("path") == "python" and x.get("level") == "beginner"), 1)


if __name__ == "__main__":
	unittest.main()
