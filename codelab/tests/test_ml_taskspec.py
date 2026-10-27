"""Plain unittest (no Frappe): the public specs of the four AI task types and of every AI Awareness lesson task never hold a hidden
test set, an accuracy goal, a challenge tier or an answer. python -m unittest codelab.tests.test_ml_taskspec
"""

import json
import unittest
from pathlib import Path

from codelab.taskspec import public_spec

LESSONS = Path(__file__).resolve().parents[2] / "frontend" / "src" / "lessons"
TYPES = ("ml_classify", "ml_tree", "ml_intent", "ai_check")
FORBIDDEN = ("hidden_test", "hiddenPhrases", "minAccuracy", "minTrainAccuracy", "rulesAccuracy", "learnAccuracy", "tiers", "verdict", "reason", "explanation")


def tasks():
	for path in sorted(LESSONS.glob("aw-*.json")):
		lesson = json.loads(path.read_text(encoding="utf-8"))
		for task in lesson["tasks"]:
			if task["type"] in TYPES:
				yield lesson["id"], task


class TestMlPublicSpecs(unittest.TestCase):
	def test_every_ai_task_of_the_course_has_a_clean_public_spec(self):
		count = 0
		for lesson, task in tasks():
			text = json.dumps(public_spec(task["type"], task["spec"]))
			for bad in FORBIDDEN:
				self.assertNotIn(bad, text, f"{lesson}/{task['id']}: {bad}")
			count += 1
		self.assertGreaterEqual(count, 15)

	def test_no_hidden_row_or_phrase_is_in_a_public_spec(self):
		for lesson, task in tasks():
			spec, text = task["spec"], json.dumps(public_spec(task["type"], task["spec"]))
			if "dataset" in spec:
				ds = spec["dataset"]
				hidden = set(ds["splits"].get("hidden_test", []))
				for row in ds["rows"]:
					if row["id"] in hidden:
						self.assertNotIn(f'"{row["id"]}"', text, f"{lesson}/{task['id']}")
			for phrase in spec.get("hiddenPhrases", []):
				self.assertNotIn(phrase["text"], text)

	def test_the_pool_of_a_teaching_task_comes_without_its_true_labels(self):
		for _lesson, task in tasks():
			if task["type"] != "ml_classify":
				continue
			pub = public_spec("ml_classify", task["spec"])
			pool = set(task["spec"]["dataset"]["splits"]["train"])
			self.assertTrue(all("y" not in r for r in pub["dataset"]["rows"] if r["id"] in pool))

	def test_a_challenge_task_says_what_is_measured_and_nothing_more(self):
		for _lesson, task in tasks():
			if task["spec"].get("challenge"):
				pub = public_spec(task["type"], task["spec"])
				self.assertEqual(set(pub["challenge"]), {"metric", "better"})


if __name__ == "__main__":
	unittest.main()
