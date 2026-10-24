"""The pure rules of timed tests (no database)."""

import unittest
from datetime import datetime, timedelta

from codelab.assess import rules

T0 = datetime(2026, 11, 2, 9, 0, 0)


class TestStatus(unittest.TestCase):
	def test_draft_until_published(self):
		self.assertEqual(rules.test_status(False, T0, T0 + timedelta(hours=1), T0 + timedelta(minutes=5)), rules.DRAFT)

	def test_scheduled_open_closed(self):
		end = T0 + timedelta(hours=1)
		self.assertEqual(rules.test_status(True, T0, end, T0 - timedelta(seconds=1)), rules.SCHEDULED)
		self.assertEqual(rules.test_status(True, T0, end, T0), rules.OPEN)
		self.assertEqual(rules.test_status(True, T0, end, end - timedelta(seconds=1)), rules.OPEN)
		self.assertEqual(rules.test_status(True, T0, end, end), rules.CLOSED)


class TestDeadline(unittest.TestCase):
	def test_duration_when_window_is_long(self):
		self.assertEqual(
			rules.attempt_deadline(T0, 30, T0 + timedelta(hours=2)), T0 + timedelta(minutes=30)
		)

	def test_end_of_window_when_it_comes_first(self):
		end = T0 + timedelta(minutes=10)
		self.assertEqual(rules.attempt_deadline(T0, 30, end), end)

	def test_past_deadline_is_strict(self):
		self.assertFalse(rules.is_past_deadline(T0, T0))
		self.assertTrue(rules.is_past_deadline(T0 + timedelta(microseconds=1), T0))


class TestCanStart(unittest.TestCase):
	def test_reasons(self):
		self.assertIsNone(rules.can_start(rules.OPEN, True, False))
		self.assertEqual(rules.can_start(rules.OPEN, False, False), "not_assigned")
		self.assertEqual(rules.can_start(rules.DRAFT, True, False), "not_assigned")
		self.assertEqual(rules.can_start(rules.SCHEDULED, True, False), "not_open_yet")
		self.assertEqual(rules.can_start(rules.CLOSED, True, False), "closed")
		self.assertEqual(rules.can_start(rules.OPEN, True, True), "already_attempted")


class TestRelease(unittest.TestCase):
	def test_immediately(self):
		self.assertTrue(rules.should_release(rules.RELEASE_IMMEDIATELY, rules.OPEN, rules.SUBMITTED, False))
		self.assertFalse(rules.should_release(rules.RELEASE_IMMEDIATELY, rules.OPEN, rules.IN_PROGRESS, False))

	def test_after_close(self):
		self.assertFalse(rules.should_release(rules.RELEASE_AFTER_CLOSE, rules.OPEN, rules.MARKED, False))
		self.assertTrue(rules.should_release(rules.RELEASE_AFTER_CLOSE, rules.CLOSED, rules.MARKED, False))

	def test_manual_needs_the_teacher(self):
		self.assertFalse(rules.should_release(rules.RELEASE_MANUAL, rules.CLOSED, rules.MARKED, False))
		self.assertTrue(rules.should_release(rules.RELEASE_MANUAL, rules.CLOSED, rules.MARKED, True))


class TestStudentState(unittest.TestCase):
	def test_states(self):
		self.assertEqual(rules.student_state(rules.SCHEDULED, None, False), rules.STATE_OPENS_LATER)
		self.assertEqual(rules.student_state(rules.OPEN, None, False), rules.STATE_OPEN)
		self.assertEqual(rules.student_state(rules.CLOSED, None, False), rules.STATE_MISSED)
		self.assertEqual(rules.student_state(rules.OPEN, rules.IN_PROGRESS, False), rules.STATE_IN_PROGRESS)
		self.assertEqual(rules.student_state(rules.CLOSED, rules.SUBMITTED, False), rules.STATE_SUBMITTED)
		self.assertEqual(rules.student_state(rules.CLOSED, rules.MARKING, True), rules.STATE_SUBMITTED)
		self.assertEqual(rules.student_state(rules.CLOSED, rules.MARKED, False), rules.STATE_SUBMITTED)
		self.assertEqual(rules.student_state(rules.CLOSED, rules.MARKED, True), rules.STATE_RESULT)


class TestScores(unittest.TestCase):
	def test_percentage(self):
		self.assertEqual(rules.percentage(5, 10), 50.0)
		self.assertEqual(rules.percentage(1, 3), 33.3)
		self.assertEqual(rules.percentage(1, 0), 0.0)
		self.assertEqual(rules.percentage(20, 10), 100.0)

	def test_code_score_is_proportional_and_capped(self):
		self.assertEqual(rules.code_score(1, 3, 3), 1.0)
		self.assertEqual(rules.code_score(2, 3, 5), 3.33)
		self.assertEqual(rules.code_score(3, 3, 5), 5.0)
		self.assertEqual(rules.code_score(0, 0, 5), 0.0)

	def test_mcq_score(self):
		self.assertEqual(rules.mcq_score("1", 1, 2), 2.0)
		self.assertEqual(rules.mcq_score("0", 1, 2), 0.0)
		self.assertEqual(rules.mcq_score("x", 1, 2), 0.0)
		self.assertEqual(rules.mcq_score(None, 1, 2), 0.0)

	def test_summary(self):
		s = rules.summarise([20.0, 50.0, 100.0, 40.0], 40)
		self.assertEqual((s["count"], s["average"], s["highest"], s["lowest"], s["pass_rate"]), (4, 52.5, 100.0, 20.0, 75))
		self.assertEqual(s["distribution"], [0, 0, 1, 0, 1, 1, 0, 0, 0, 1])
		self.assertIsNone(rules.summarise([], 40)["average"])

	def test_csv_safe(self):
		self.assertEqual(rules.csv_safe("=1+1"), "'=1+1")
		self.assertEqual(rules.csv_safe("@sum"), "'@sum")
		self.assertEqual(rules.csv_safe("Asha"), "Asha")
		self.assertEqual(rules.csv_safe(None), "")


if __name__ == "__main__":
	unittest.main()
