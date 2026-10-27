"""The class leaderboard numbers: only counts, never names, and nothing until three people have a result.

Plain unittest (no Frappe needed): python -m unittest codelab.tests.test_leaderboard
The same cases are run against the JavaScript copy (frontend/tests/unit/classStat.test.mjs).
"""

import unittest

from codelab.leaderboard import MIN_CLASS_RESULTS, challenge_stat, class_stat

CASES = [
	# mine, others, expected
	(None, [20, 30], {"mine": None, "shown": False, "out_of": 2}),
	(25, [], {"mine": 25, "shown": False, "out_of": 1}),
	(25, [30], {"mine": 25, "shown": False, "out_of": 2}),
	(25, [None, None, 30], {"mine": 25, "shown": False, "out_of": 2}),
	(25, [20, 30], {"mine": 25, "shown": True, "out_of": 3, "best": 20, "rank": 2, "percentile": 50}),
	(20, [20, 30, 40, 50], {"mine": 20, "shown": True, "out_of": 5, "best": 20, "rank": 1, "percentile": 75}),
	(50, [20, 30, 40], {"mine": 50, "shown": True, "out_of": 4, "best": 20, "rank": 4, "percentile": 0}),
	(30, [30, 30, 30], {"mine": 30, "shown": True, "out_of": 4, "best": 30, "rank": 1, "percentile": 0}),
]

# challenges: decimals and either direction (the same cases are in frontend/tests/unit/classStat.test.mjs)
CHALLENGE_CASES = [
	(None, [20.5, 30.5], True, {"mine": None, "shown": False, "out_of": 2}),
	(18.74, [20.5], True, {"mine": 18.74, "shown": False, "out_of": 2}),
	(18.74, [20.5, 30.25], True, {"mine": 18.74, "shown": True, "out_of": 3, "best": 18.74, "rank": 1, "percentile": 100}),
	(25.1, [20.5, 30.25, 18.0], True, {"mine": 25.1, "shown": True, "out_of": 4, "best": 18.0, "rank": 3, "percentile": 33}),
	(25.1, [20.5, 30.25, 18.0], False, {"mine": 25.1, "shown": True, "out_of": 4, "best": 30.25, "rank": 2, "percentile": 67}),
	(3.004, [3.0, 3.001, 2.9], True, {"mine": 3.0, "shown": True, "out_of": 4, "best": 2.9, "rank": 2, "percentile": 0}),
]


class TestChallengeStat(unittest.TestCase):
	def test_cases(self):
		for mine, others, lower, expected in CHALLENGE_CASES:
			self.assertEqual(challenge_stat(mine, others, lower), expected, (mine, others, lower))

	def test_bad_values_are_ignored(self):
		self.assertEqual(challenge_stat(5, [True, "7", 0, -3, float("nan"), float("inf"), 6, 7])["out_of"], 3)


class TestClassStat(unittest.TestCase):
	def test_cases(self):
		for mine, others, expected in CASES:
			self.assertEqual(class_stat(mine, others), expected, (mine, others))

	def test_needs_three_results(self):
		self.assertEqual(MIN_CLASS_RESULTS, 3)

	def test_nothing_that_could_name_a_person(self):
		out = class_stat(25, [20, 30, 40])
		self.assertEqual(sorted(out), ["best", "mine", "out_of", "percentile", "rank", "shown"])
		self.assertTrue(all(isinstance(v, (int, bool)) for v in out.values()))

	def test_bad_values_are_ignored(self):
		self.assertEqual(class_stat(25, [True, "7", 0, -3, 1.5, 30, 40])["out_of"], 3)
		self.assertFalse(class_stat(True, [20, 30])["shown"])
		self.assertFalse(class_stat(0, [20, 30])["shown"])


if __name__ == "__main__":
	unittest.main()
