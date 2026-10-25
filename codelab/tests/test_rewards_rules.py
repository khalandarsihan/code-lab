"""Stars, points, levels and badges: the rules, with no database.

Plain unittest (no Frappe needed): python -m unittest codelab.tests.test_rewards_rules
The same cases are run against the JavaScript copy (frontend/tests/unit/rewards.test.mjs).
"""

import json
import unittest
from pathlib import Path

from codelab.rewards_rules import BADGE_IDS, LEVEL_STARTS, badges_earned, level_for, points_for, task_stars

CASES = json.loads((Path(__file__).parent / "rewards_cases.json").read_text(encoding="utf8"))


class TestRewardRules(unittest.TestCase):
	def test_stars(self):
		for c in CASES["stars"]:
			self.assertEqual(task_stars(c["firstTry"], c["hints"], c["solutionViewed"]), c["stars"], c)

	def test_points(self):
		for c in CASES["points"]:
			self.assertEqual(points_for(c["tasks"], c["stars"]), c["points"], c)

	def test_levels(self):
		for c in CASES["levels"]:
			got = level_for(c["points"])
			self.assertEqual((got["level"], got["percent"], got["to"]), (c["level"], c["percent"], c["to"]), c)

	def test_ten_levels_that_only_go_up(self):
		self.assertEqual(len(LEVEL_STARTS), 10)
		self.assertEqual(list(LEVEL_STARTS), sorted(set(LEVEL_STARTS)))

	def test_badges(self):
		for c in CASES["badges"]:
			self.assertEqual(badges_earned(c["facts"]), c["badges"], c["name"])

	def test_every_badge_the_rules_can_give_is_in_the_list(self):
		everything = {
			"completed_tasks": 99, "completed_lessons": 9, "completed_courses": ["a"], "total_stars": 999, "three_star_tasks": 9,
			"two_plus_star_tasks": 99, "robot_passed": True, "challenge_gold": True, "sumo_passed": True, "circuit_passed": True,
			"streak_days": 99,
		}  # fmt: skip
		self.assertEqual([b for b, _ in badges_earned(everything)], list(BADGE_IDS))

	def test_a_missing_fact_counts_as_nothing(self):
		self.assertEqual(badges_earned({}), [])


if __name__ == "__main__":
	unittest.main()
