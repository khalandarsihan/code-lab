"""Challenges (a score and Bronze / Silver / Gold tiers): the score comes from the marker, the class numbers are private,
and a teacher can hide, reset and window a leaderboard.

Needs a Frappe site like the other tests (bench --site <site> run-tests --app codelab --module codelab.tests.test_challenges).
"""

import json
from datetime import timedelta
from pathlib import Path
from unittest import mock

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import add_to_date, now_datetime

from codelab import api
from codelab.assess import clock, marking
from codelab.exceptions import CheckerUnavailable, InvalidAttempt
from codelab.tests.utils import (
	as_user,
	make_activity_lesson,
	make_class,
	make_student,
	make_teacher,
	prepare,
	reset_save_rate_limit,
)

LESSONS = Path(frappe.get_app_path("codelab")).parent / "frontend" / "src" / "lessons"


def task_of(lesson_id, task_id):
	lesson = json.loads((LESSONS / f"{lesson_id}.json").read_text(encoding="utf-8"))
	task = next(t for t in lesson["tasks"] if t["id"] == task_id)
	return {"task_id": task["id"], "task_type": task["type"], "spec": task["spec"], "solution": task["solution"]}


MAZE = task_of("rc-01-maze-escape", "shortest-way")  # robot_grid, metric "steps", lower is better
RACE = task_of("rc-03-line-race", "first-lap")  # robot_nav, metric "time"
SUMO = task_of("rc-05-sumo-bots", "warm-up")  # robot_sumo, metric "totalTime"
ANSWER = json.dumps(MAZE["solution"])


def passes(value, stars):
	return {"passed": True, "score": 1, "details": {"challenge": {"metric": "steps", "value": value, "stars": stars}}}


class ChallengeCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.t1 = make_teacher("ch.t1@codelab.test")
		cls.t2 = make_teacher("ch.t2@codelab.test")
		cls.students = [make_student(f"ch.s{i}@codelab.test") for i in range(1, 6)]
		cls.s1, cls.s2, cls.s3, cls.s4, cls.s5 = cls.students
		cls.class1 = make_class("Ch class", cls.t1, cls.students[:4])

	def setUp(self):
		reset_save_rate_limit()
		make_activity_lesson("ch-lesson", tasks=[MAZE, RACE, SUMO])

	def configured(self):
		return mock.patch.dict(frappe.local.conf, {"codelab_marker_url": "http://marker.invalid", "codelab_marker_secret": "s" * 24})

	def attempt(self, student, value, stars, *, claimed_pass=True, marker=None):
		reply = marker if marker is not None else passes(value, stars)
		with self.configured(), mock.patch.object(marking, "check_activity", return_value=reply) as call, as_user(student):
			api.save_attempt("ch-lesson", "shortest-way", ANSWER, int(claimed_pass), 1)
		return call

	def progress(self, student):
		return frappe.db.get_value(
			"Lab Task Progress", {"student": student, "lesson": "ch-lesson", "task_id": "shortest-way"}, ["best_score", "stars"], as_dict=True
		)


class TestTheScoreComesFromTheMarker(ChallengeCase):
	def test_the_marker_decides_the_score_and_the_stars_and_only_ever_improves(self):
		self.attempt(self.s1, 40, 1)
		self.assertEqual((self.progress(self.s1).best_score, self.progress(self.s1).stars), (40, 1))
		self.attempt(self.s1, 55, 1)  # worse: the best stays
		self.assertEqual(self.progress(self.s1).best_score, 40)
		self.attempt(self.s1, 28, 3)
		self.assertEqual((self.progress(self.s1).best_score, self.progress(self.s1).stars), (28, 3))
		scores = frappe.get_all("Lab Task Attempt", filters={"student": self.s1, "lesson": "ch-lesson"}, fields=["score", "stars"], order_by="creation asc")
		self.assertEqual([(a.score, a.stars) for a in scores], [(40, 1), (55, 1), (28, 3)])

	def test_nothing_is_stored_when_the_marker_says_no_or_is_not_there(self):
		self.attempt(self.s2, 10, 3, marker={"passed": False, "score": 0, "details": {}})  # the browser claimed a pass, the marker did not
		self.assertFalse(self.progress(self.s2).best_score)
		with self.configured(), mock.patch.object(marking, "check_activity", side_effect=CheckerUnavailable("down")), as_user(self.s2):
			api.save_attempt("ch-lesson", "shortest-way", ANSWER, 1, 1)
		self.assertFalse(self.progress(self.s2).best_score)
		self.assertEqual(self.progress(self.s2).stars, 0)

	def test_a_failed_check_never_asks_the_marker(self):
		call = self.attempt(self.s2, 99, 1, claimed_pass=False)
		call.assert_not_called()

	def test_the_marker_is_asked_with_the_full_spec(self):
		call = self.attempt(self.s1, 30, 2)
		args = call.call_args[0]
		self.assertEqual(args[0], "robot_grid")
		self.assertIn("tiers", args[1]["challenge"])  # the marker needs the tiers; students never get them from the spec

	def test_a_tier_value_that_is_not_a_number_is_ignored(self):
		for bad in ({"value": "fast", "stars": 3}, {"value": 12, "stars": 9}, {"value": True, "stars": 1}, {"value": float("nan"), "stars": 1}):
			self.attempt(self.s3, 0, 0, marker={"passed": True, "score": 1, "details": {"challenge": {"metric": "steps", **bad}}})
		self.assertFalse(self.progress(self.s3).best_score)


class TestWhatStudentsAreSent(ChallengeCase):
	def test_the_public_spec_has_the_metric_but_never_the_tiers(self):
		with as_user(self.s1):
			lesson = api.get_lesson("ch-lesson")
		text = json.dumps(lesson)
		self.assertEqual(lesson["tasks"][0]["spec"]["challenge"], {"metric": "steps", "better": "lower"})
		for secret in ("tiers", "bronze", "silver", "gold", "hiddenWorlds", "opponents", '"solution"'):
			self.assertNotIn(secret, text, secret)

	def test_the_class_numbers_are_numbers_only_and_wait_for_three_results(self):
		self.attempt(self.s1, 40, 1)
		with as_user(self.s1):
			self.assertFalse(api.get_task_stat("ch-lesson", "shortest-way")["shown"])
		for student, value in ((self.s2, 28), (self.s3, 52), (self.s4, 60)):
			self.attempt(student, value, 2)
		with as_user(self.s1):
			stat = api.get_task_stat("ch-lesson", "shortest-way")
		self.assertEqual((stat["shown"], stat["out_of"], stat["best"], stat["rank"], stat["percentile"]), (True, 4, 28, 2, 67))
		text = json.dumps(stat)
		for person in [*self.students, "ch.s", "full_name"]:
			self.assertNotIn(person, text)

	def test_students_outside_the_class_see_nothing_of_it_and_are_not_counted(self):
		self.attempt(self.s1, 40, 1)
		self.attempt(self.s5, 12, 3)  # not in the class
		with as_user(self.s5):
			stat = api.get_task_stat("ch-lesson", "shortest-way")
		self.assertEqual((stat["in_class"], stat["shown"]), (False, False))
		with as_user(self.s1):
			self.assertEqual(api.get_task_stat("ch-lesson", "shortest-way")["out_of"], 1)

	def test_a_task_without_a_challenge_has_no_stat(self):
		make_activity_lesson("ch-plain", tasks=[task_of("rg-01-give-commands", "straight")])
		with as_user(self.s1):
			self.assertEqual(api.get_task_stat("ch-plain", "straight"), {"available": False})


class TestTheTeacherBoard(ChallengeCase):
	def fill(self):
		for student, value, stars in ((self.s1, 40, 1), (self.s2, 28, 3), (self.s3, 28, 3), (self.s4, 52, 2)):
			self.attempt(student, value, stars)

	def test_a_teacher_sees_names_ranks_and_stars_in_their_own_class_only(self):
		self.fill()
		with as_user(self.t1):
			board = api.get_challenge_board(self.class1.name, "ch-lesson", "shortest-way")
		self.assertEqual([(r["student"], r["rank"], r["stars"]) for r in board["rows"]][:3], [(self.s2, 1, 3), (self.s3, 1, 3), (self.s1, 3, 1)])
		self.assertTrue(all(r["full_name"] for r in board["rows"]))
		self.assertEqual(board["tiers"]["gold"], MAZE["spec"]["challenge"]["tiers"]["gold"])
		with as_user(self.t2), self.assertRaises(frappe.DoesNotExistError):
			api.get_challenge_board(self.class1.name, "ch-lesson", "shortest-way")
		with as_user(self.s1), self.assertRaises(frappe.PermissionError):
			api.get_challenge_board(self.class1.name, "ch-lesson", "shortest-way")

	def test_only_a_challenge_can_have_a_board(self):
		with as_user(self.t1), self.assertRaises(frappe.DoesNotExistError):
			api.get_challenge_board(self.class1.name, "ch-lesson", "no-such-task")

	def test_hiding_the_board_hides_it_from_students_and_showing_it_brings_it_back(self):
		self.fill()
		with as_user(self.t1):
			self.assertTrue(api.set_challenge_board(self.class1.name, "ch-lesson", "shortest-way", hidden=1)["hidden"])
		with as_user(self.s1):
			stat = api.get_task_stat("ch-lesson", "shortest-way")
		self.assertEqual((stat["hidden"], stat["shown"]), (True, False))
		self.assertNotIn("best", stat)
		with as_user(self.t1):
			api.set_challenge_board(self.class1.name, "ch-lesson", "shortest-way", hidden=0)
		with as_user(self.s1):
			self.assertTrue(api.get_task_stat("ch-lesson", "shortest-way")["shown"])

	def test_a_reset_ignores_older_attempts_and_deletes_nothing(self):
		self.fill()
		before = frappe.db.count("Lab Task Attempt", {"lesson": "ch-lesson"})
		with as_user(self.t1):
			api.set_challenge_board(self.class1.name, "ch-lesson", "shortest-way", reset=1)
			self.assertEqual(api.get_challenge_board(self.class1.name, "ch-lesson", "shortest-way")["rows"], [])
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"lesson": "ch-lesson"}), before)
		self.assertEqual(self.progress(self.s2).best_score, 28)  # a student's own best of all time is untouched
		frappe.db.set_value("Lab Challenge Setting", {"lab_class": self.class1.name}, "reset_on", add_to_date(now_datetime(), seconds=-5))
		self.attempt(self.s2, 33, 3)  # a new attempt after the reset counts
		with as_user(self.t1):
			rows = api.get_challenge_board(self.class1.name, "ch-lesson", "shortest-way")["rows"]
		self.assertEqual([(r["student"], r["score"]) for r in rows], [(self.s2, 33)])

	def test_a_challenge_day_only_counts_attempts_inside_its_window(self):
		now = now_datetime()
		ms = lambda delta: clock.to_ms(now + delta)  # noqa: E731
		with as_user(self.t1):
			board = api.set_challenge_board(
				self.class1.name, "ch-lesson", "shortest-way", window_start_ms=ms(timedelta(hours=1)), window_end_ms=ms(timedelta(hours=2))
			)
		self.assertAlmostEqual(board["window_start_ms"], ms(timedelta(hours=1)), delta=1000)
		self.attempt(self.s1, 30, 2)  # before the window: saved, but it does not count for the class
		with as_user(self.t1):
			self.assertEqual(api.get_challenge_board(self.class1.name, "ch-lesson", "shortest-way")["rows"], [])
		self.assertEqual(self.progress(self.s1).best_score, 30)
		with as_user(self.t1):
			api.set_challenge_board(self.class1.name, "ch-lesson", "shortest-way", clear_window=1)
			self.assertEqual(len(api.get_challenge_board(self.class1.name, "ch-lesson", "shortest-way")["rows"]), 1)
		with as_user(self.t1), self.assertRaises(InvalidAttempt):
			api.set_challenge_board(self.class1.name, "ch-lesson", "shortest-way", window_start_ms=ms(timedelta(hours=3)), window_end_ms=ms(timedelta(hours=2)))

	def test_the_list_of_challenges_is_for_teachers(self):
		with as_user(self.t1):
			found = {(c["lesson"], c["task_id"]): c for c in api.list_challenges()}
		self.assertEqual(found[("ch-lesson", "shortest-way")]["metric"], "steps")
		self.assertEqual(found[("ch-lesson", "first-lap")]["metric"], "time")
		self.assertEqual(found[("ch-lesson", "warm-up")]["metric"], "totalTime")
		with as_user(self.s1), self.assertRaises(frappe.PermissionError):
			api.list_challenges()
