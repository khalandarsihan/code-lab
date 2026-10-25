"""Frappe <-> the REAL marker service. Skipped unless CODELAB_TEST_MARKER_URL and CODELAB_TEST_MARKER_SECRET are set
(CI starts the marker and sets them; locally: `cd marker && MARKER_SHARED_SECRET=... npm start`)."""

import json
import os
import unittest
from unittest import mock

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.assess import marking, service
from codelab.tests.utils import (
	as_user,
	item_names,
	make_class,
	make_lesson,
	make_student,
	make_teacher,
	make_test,
	prepare,
	reset_save_rate_limit,
)

URL = os.environ.get("CODELAB_TEST_MARKER_URL")
SECRET = os.environ.get("CODELAB_TEST_MARKER_SECRET")


@unittest.skipUnless(URL and SECRET, "no marker configured for the tests")
class TestAgainstTheRealMarker(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.t1 = make_teacher("mi.t1@codelab.test")
		cls.s1 = make_student("mi.s1@codelab.test")
		cls.class1 = make_class("Mi class", cls.t1, [cls.s1])
		make_lesson(
			"mi-lesson",
			task_count=1,
			tests=[
				{"label": "Prints hello", "stdoutIncludes": "hello"},
				{"label": "Prints exactly Hello, Asha", "stdoutEquals": "Hello, Asha"},
			],
		)

	def setUp(self):
		reset_save_rate_limit()

	def configured(self):
		return mock.patch.dict(frappe.local.conf, {"codelab_marker_url": URL, "codelab_marker_secret": SECRET})

	def take(self, code):
		test = make_test(
			self.t1, [self.class1], items=[{"item_type": "Code task", "marks": 4, "lesson": "mi-lesson", "task_id": "task1"}], release="Immediately after submit"
		)
		ids = item_names(test)
		with self.configured(), mock.patch("frappe.enqueue"), as_user(self.s1):
			attempt = api.start_test(test.name)["attempt"]
			api.save_answer(attempt, ids[1], code)
			api.submit_test(attempt)
		with self.configured():
			marking.mark_attempt(attempt)
		return attempt

	def test_a_correct_answer_gets_full_marks(self):
		attempt = self.take('print("Hello, Asha")')
		row = frappe.db.get_value("Lab Test Attempt", attempt, ["status", "total_score", "percentage"], as_dict=True)
		self.assertEqual((row.status, row.total_score, row.percentage), ("Marked", 4, 100))
		details = json.loads(service.answers_of(attempt)[0].auto_details)
		self.assertEqual((details["tests_passed"], details["tests_total"]), (2, 2))

	def test_a_half_right_answer_gets_half_the_marks(self):
		attempt = self.take('print("hello there")')
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", attempt, "total_score"), 2)

	def test_an_infinite_loop_is_a_failed_answer_not_a_failed_job(self):
		attempt = self.take("while True:\n    pass")
		row = frappe.db.get_value("Lab Test Attempt", attempt, ["status", "total_score"], as_dict=True)
		self.assertEqual((row.status, row.total_score), ("Marked", 0))
		self.assertEqual(json.loads(service.answers_of(attempt)[0].auto_details)["contained"], "timeout")

	def test_a_wrong_secret_is_refused_and_not_retried(self):
		test = make_test(
			self.t1, [self.class1], items=[{"item_type": "Code task", "marks": 1, "lesson": "mi-lesson", "task_id": "task1"}], title="Wrong secret"
		)
		ids = item_names(test)
		with self.configured(), mock.patch("frappe.enqueue"), as_user(self.s1):
			attempt = api.start_test(test.name)["attempt"]
			api.save_answer(attempt, ids[1], "print(1)")
			api.submit_test(attempt)
		with mock.patch.dict(frappe.local.conf, {"codelab_marker_url": URL, "codelab_marker_secret": "x" * 30}):
			marking.mark_attempt(attempt)
		row = frappe.db.get_value("Lab Test Attempt", attempt, ["status", "marking_tries", "marking_error"], as_dict=True)
		self.assertEqual((row.status, row.marking_tries), ("Marking", marking.MAX_TRIES))
		self.assertIn("refused", row.marking_error)


@unittest.skipUnless(URL and SECRET, "no marker configured for the tests")
class TestActivitiesAgainstTheRealMarker(FrappeTestCase):
	"""The same checker code as the browser, through the real sandboxed marker: check_task and a marked test."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		from codelab.tests.utils import make_activity_lesson

		cls.t1 = make_teacher("ma.t1@codelab.test")
		cls.s1 = make_student("ma.s1@codelab.test")
		cls.class1 = make_class("Ma class", cls.t1, [cls.s1])
		make_activity_lesson("ma-lesson")

	def setUp(self):
		reset_save_rate_limit()

	def configured(self):
		return mock.patch.dict(frappe.local.conf, {"codelab_marker_url": URL, "codelab_marker_secret": SECRET})

	def test_check_task_returns_feedback_for_this_answer_only(self):
		with self.configured(), as_user(self.s1):
			right = api.check_task("ma-lesson", "spot", json.dumps({"selected": ["from", "ask"]}))
			partial = api.check_task("ma-lesson", "spot", json.dumps({"selected": ["from"]}))
			story = api.check_task("ma-lesson", "story", json.dumps({"path": [0]}))
		self.assertTrue(right["passed"])
		self.assertEqual(right["score"], 1)
		self.assertFalse(partial["passed"])
		self.assertEqual(partial["details"]["missed"], 1)
		self.assertIn("SECRET-REASON-FROM", json.dumps(partial))  # the part the student marked is explained
		self.assertNotIn("SECRET-REASON-ASK", json.dumps(partial))  # the one they missed is not
		self.assertEqual(story["details"]["ending"], "unsafe")
		self.assertIn("SECRET-FEEDBACK-BAD", json.dumps(story))
		self.assertNotIn("SECRET-FEEDBACK-GOOD", json.dumps(story))

	def test_a_test_with_activities_is_marked_end_to_end(self):
		items = [
			{"item_type": "Code task", "marks": 4, "lesson": "ma-lesson", "task_id": "quiz"},
			{"item_type": "Code task", "marks": 6, "lesson": "ma-lesson", "task_id": "spot"},
		]
		test = make_test(self.t1, [self.class1], items=items, release="Immediately after submit")
		ids = item_names(test)
		with self.configured(), mock.patch("frappe.enqueue"), as_user(self.s1):
			attempt = api.start_test(test.name)["attempt"]
			api.save_answer(attempt, ids[1], json.dumps({"selected": [1]}))
			api.save_answer(attempt, ids[2], json.dumps({"selected": ["from"]}))  # one of two warning signs
			api.submit_test(attempt)
		with self.configured():
			marking.mark_attempt(attempt)
		row = frappe.db.get_value("Lab Test Attempt", attempt, ["status", "total_score"], as_dict=True)
		self.assertEqual((row.status, row.total_score), ("Marked", 7.0))  # 4 + 6 x 0.5
		answers = {a.item: a for a in service.answers_of(attempt)}
		self.assertEqual(json.loads(answers[ids[2]].auto_details)["task"]["missed"], 1)
