"""public_spec: nothing secret leaves the server, and the Python version agrees with the JavaScript checkers.

Plain unittest (no Frappe needed): python -m unittest codelab.tests.test_taskspec
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

from codelab.taskspec import TASK_TYPES, is_activity, normalize_passage, public_spec

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "frontend" / "scripts" / "dump-public-specs.mjs"


def js_specs():
	node = shutil.which("node")
	if not node or not SCRIPT.exists():
		return None
	out = subprocess.run([node, str(SCRIPT)], capture_output=True, text=True, check=True, cwd=ROOT / "frontend")
	return json.loads(out.stdout)


class TestPublicSpec(unittest.TestCase):
	def test_is_activity(self):
		self.assertFalse(is_activity(None))
		self.assertFalse(is_activity(""))
		self.assertFalse(is_activity("code"))
		for t in TASK_TYPES:
			self.assertTrue(is_activity(t))

	def test_unknown_type_and_bad_spec(self):
		with self.assertRaises(ValueError):
			public_spec("nope", {})
		with self.assertRaises(ValueError):
			public_spec("mcq", [])

	def test_mcq_hides_the_answer_and_the_explanation(self):
		spec = {"question": "q", "options": ["a", "b", "c"], "correct": [1], "explanation": "because b"}
		pub = public_spec("mcq", spec)
		self.assertEqual(pub, {"question": "q", "options": ["a", "b", "c"], "multiple": False, "shuffle": True})
		self.assertNotIn("because", json.dumps(pub))

	def test_scenario_has_no_safe_tags_feedback_or_kind_of_ending(self):
		spec = {
			"start": "n1",
			"nodes": {
				"n1": {"text": "t", "choices": [{"label": "x", "next": "n2", "feedback": "secret one", "safe": True}, {"label": "y", "next": "n3", "feedback": "secret two", "safe": False}]},
				"n2": {"text": "ok", "end": "safe"},
				"n3": {"text": "no", "end": "unsafe"},
			},
		}
		text = json.dumps(public_spec("scenario", spec))
		for secret in ("secret", "safe", "unsafe", "feedback"):
			self.assertNotIn(secret, text)
		self.assertIn('"end": true', text)

	def test_hotspot_has_no_reasons_or_flags(self):
		spec = {"kind": "email", "segments": [{"id": "a", "text": "x", "suspicious": True, "reason": "why a"}, {"id": "b", "text": "y", "suspicious": False}, {"id": "c", "text": "z", "part": "body", "suspicious": False}]}
		text = json.dumps(public_spec("hotspot", spec))
		self.assertNotIn("why a", text)
		self.assertNotIn("suspicious", text)

	def test_passage_is_normalised_like_the_checker(self):
		self.assertEqual(normalize_passage("a\r\nb\rc"), "a\nb\nc")

	def test_python_and_javascript_agree_on_every_lesson_and_example(self):
		specs = js_specs()
		if specs is None:
			self.skipTest("node is not available")
		self.assertGreaterEqual({s["type"] for s in specs}, set(TASK_TYPES))
		for entry in specs:
			self.assertEqual(public_spec(entry["type"], entry["spec"]), entry["public"], entry["where"])

	def test_robot_grid_sends_the_visible_world_and_the_goals_but_never_hidden_worlds(self):
		spec = {
			"prompt": "p",
			"world": {"rows": ["S..G"]},
			"hiddenWorlds": [{"rows": ["S...G"]}, {"rows": ["S.G"]}],
			"allowedBlocks": ["move_forward"],
			"mode": "both",
			"rules": {"reachGoal": True, "maxBlocks": 3},
			"leaderboard": True,
		}
		pub = public_spec("robot_grid", spec)
		self.assertEqual(pub["hiddenCount"], 2)
		self.assertEqual(pub["world"], {"rows": ["S..G"]})
		self.assertEqual(pub["rules"], {"reachGoal": True, "maxBlocks": 3})
		self.assertIs(pub["leaderboard"], True)
		text = json.dumps(pub)
		for secret in ("hiddenWorlds", "S...G", "S.G"):
			self.assertNotIn(secret, text)
		self.assertEqual(public_spec("robot_grid", {"world": {"rows": ["SG"]}, "rules": {"reachGoal": True}})["mode"], "blocks")

	def test_robot_nav_sends_the_visible_world_and_the_goals_but_never_hidden_worlds_or_tiers(self):
		spec = {
			"prompt": "p",
			"world": {"width": 200, "height": 100, "start": {"x": 10, "y": 50, "heading": 90}},
			"hiddenWorlds": [{"width": 333, "height": 100, "start": {"x": 10, "y": 50, "heading": 90}}],
			"allowedBlocks": ["drive"],
			"rules": {"stopGap": {"max": 25}},
			"challenge": {"metric": "time", "better": "lower", "tiers": {"bronze": 9.11, "silver": 8.22, "gold": 7.77}},
			"opponents": [{"strategy": "charger"}],
		}
		pub = public_spec("robot_nav", spec)
		self.assertEqual(pub["hiddenCount"], 1)
		self.assertEqual(pub["mode"], "blocks")
		self.assertEqual(pub["graph"], [])
		self.assertEqual(pub["rules"], {"stopGap": {"max": 25}})
		self.assertEqual(pub["challenge"], {"metric": "time", "better": "lower"})
		text = json.dumps(pub)
		for secret in ("hiddenWorlds", "333", "tiers", "bronze", "silver", "gold", "7.77", "8.22", "9.11", "opponents", "charger"):
			self.assertNotIn(secret, text)

	def test_circuit_sends_the_parts_and_the_situations_but_never_what_must_be_true(self):
		spec = {
			"parts": {"battery": 1, "led": 1},
			"fixed": [{"id": "battery1", "type": "battery", "volts": 4.5}],
			"states": [{"label": "On", "inputs": {"switch1": True}, "expect": [{"part": "led", "state": "on"}]}],
			"rules": [{"rule": "resistorInSeriesWithLed"}],
		}
		pub = public_spec("circuit", spec)
		self.assertEqual(pub["situations"], [{"label": "On", "inputs": {"switch1": True}}])
		self.assertEqual(pub["batteryVolts"], [3, 4.5, 9])
		text = json.dumps(pub)
		for secret in ("expect", "rules", "resistorInSeriesWithLed", '"state"'):
			self.assertNotIn(secret, text)


if __name__ == "__main__":
	unittest.main()
