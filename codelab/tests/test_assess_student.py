"""Timed tests, student side: who may start, the deadline, autosave, submit, what is never sent, results."""

import json
from datetime import timedelta
from unittest import mock

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import now_datetime

from codelab import api
from codelab.assess import scheduler, service
from codelab.exceptions import (
	AlreadyAttempted,
	DeadlinePassed,
	InvalidAttempt,
	ResultNotReleased,
	TestClosed,
	TestNotOpen,
)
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


def at(moment):
	"""Pretend the server clock says `moment`."""
	return mock.patch("codelab.assess.clock.now", return_value=moment)


class AssessCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		make_lesson("assess-lesson")
		cls.t1 = make_teacher("as.t1@codelab.test")
		cls.t2 = make_teacher("as.t2@codelab.test")
		cls.s1 = make_student("as.s1@codelab.test")
		cls.s2 = make_student("as.s2@codelab.test")
		cls.s3 = make_student("as.s3@codelab.test")  # in another teacher's class
		cls.s4 = make_student("as.s4@codelab.test")  # in no class
		cls.class1 = make_class("As class 1", cls.t1, [cls.s1, cls.s2])
		cls.class2 = make_class("As class 2", cls.t2, [cls.s3])

	def setUp(self):
		reset_save_rate_limit()
		self.test = make_test(self.t1, [self.class1])
		self.ids = item_names(self.test)  # {1: mcq row, 2: code row}


class TestUpcomingAndIntro(AssessCase):
	def test_an_assigned_student_sees_the_open_test(self):
		with as_user(self.s1):
			tests = api.get_upcoming_tests()["tests"]
		mine = next(t for t in tests if t["id"] == self.test.name)
		self.assertEqual(mine["state"], "open")
		self.assertEqual(mine["status"], "Open")
		self.assertEqual(mine["item_count"], 2)
		self.assertEqual(mine["total_marks"], 5)
		self.assertTrue(mine["can_start"])

	def test_students_outside_the_class_do_not_see_it(self):
		for student in (self.s3, self.s4):
			with as_user(student):
				self.assertNotIn(self.test.name, [t["id"] for t in api.get_upcoming_tests()["tests"]])

	def test_a_draft_is_invisible_to_students(self):
		draft = make_test(self.t1, [self.class1], published=0)
		with as_user(self.s1):
			self.assertNotIn(draft.name, [t["id"] for t in api.get_upcoming_tests()["tests"]])
			with self.assertRaises(frappe.DoesNotExistError):
				api.get_test_intro(draft.name)
			with self.assertRaises(frappe.DoesNotExistError):
				api.start_test(draft.name)

	def test_scheduled_and_missed_states(self):
		now = now_datetime()
		later = make_test(self.t1, [self.class1], start=now + timedelta(hours=1), end=now + timedelta(hours=2), title="Later")
		over = make_test(self.t1, [self.class1], start=now - timedelta(hours=3), end=now - timedelta(hours=1), title="Over")
		with as_user(self.s1):
			by_id = {t["id"]: t for t in api.get_upcoming_tests()["tests"]}
		self.assertEqual(by_id[later.name]["state"], "opens_later")
		self.assertFalse(by_id[later.name]["can_start"])
		self.assertEqual(by_id[over.name]["state"], "missed")

	def test_old_closed_tests_drop_off_the_list(self):
		now = now_datetime()
		old = make_test(self.t1, [self.class1], start=now - timedelta(days=90), end=now - timedelta(days=89))
		with as_user(self.s1):
			self.assertNotIn(old.name, [t["id"] for t in api.get_upcoming_tests()["tests"]])

	def test_intro_has_rules_but_no_questions_or_answers(self):
		with as_user(self.s1):
			intro = api.get_test_intro(self.test.name)
		self.assertEqual(intro["duration_minutes"], 30)
		self.assertFalse(intro["allow_hints"])
		self.assertFalse(intro["allow_check_during_test"])
		text = json.dumps(intro)
		self.assertNotIn("correct_option", text)
		self.assertNotIn("What does print do", text)
		self.assertNotIn("items", intro)

	def test_home_lists_upcoming_tests(self):
		with as_user(self.s1):
			home = api.get_home()
		self.assertIn(self.test.name, [t["id"] for t in home["upcoming_tests"]])


class TestStarting(AssessCase):
	def test_start_inside_the_window_computes_the_deadline_on_the_server(self):
		now = now_datetime()
		with at(now), as_user(self.s1):
			result = api.start_test(self.test.name)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", result["attempt"], "student"), self.s1)
		self.assertEqual(frappe.utils.get_datetime(result["deadline"]), now + timedelta(minutes=30))
		self.assertEqual(result["status"], "In progress")

	def test_deadline_is_capped_by_the_end_of_the_window(self):
		now = now_datetime()
		short = make_test(self.t1, [self.class1], start=now - timedelta(minutes=5), end=now + timedelta(minutes=10), duration=60)
		with at(now), as_user(self.s1):
			result = api.start_test(short.name)
		self.assertEqual(frappe.utils.get_datetime(result["deadline"]), now + timedelta(minutes=10))

	def test_the_client_cannot_choose_times(self):
		with as_user(self.s1):
			with self.assertRaises(TypeError):
				api.start_test(self.test.name, started_at="2000-01-01", deadline="2999-01-01")

	def test_cannot_start_before_the_window_opens(self):
		now = now_datetime()
		future = make_test(self.t1, [self.class1], start=now + timedelta(minutes=30), end=now + timedelta(hours=2))
		with as_user(self.s1):
			with self.assertRaises(TestNotOpen):
				api.start_test(future.name)
		self.assertFalse(frappe.db.exists("Lab Test Attempt", {"test": future.name}))

	def test_cannot_start_after_the_window_closes(self):
		now = now_datetime()
		past = make_test(self.t1, [self.class1], start=now - timedelta(hours=2), end=now - timedelta(minutes=1))
		with as_user(self.s1):
			with self.assertRaises(TestClosed):
				api.start_test(past.name)

	def test_start_exactly_when_it_opens_and_not_at_the_end(self):
		now = now_datetime()
		test = make_test(self.t1, [self.class1], start=now, end=now + timedelta(minutes=20))
		with at(now), as_user(self.s1):
			api.start_test(test.name)
		with at(now + timedelta(minutes=20)), as_user(self.s2):
			with self.assertRaises(TestClosed):
				api.start_test(test.name)

	def test_students_not_in_an_assigned_class_cannot_start(self):
		for student in (self.s3, self.s4):
			with as_user(student), self.assertRaises(frappe.DoesNotExistError):
				api.start_test(self.test.name)
		self.assertFalse(frappe.db.exists("Lab Test Attempt", {"test": self.test.name}))

	def test_teachers_cannot_start_a_test(self):
		with as_user(self.t1), self.assertRaises(frappe.DoesNotExistError):
			api.start_test(self.test.name)

	def test_guests_are_refused(self):
		with as_user("Guest"), self.assertRaises(frappe.AuthenticationError):
			api.start_test(self.test.name)

	def test_starting_twice_resumes_the_same_attempt(self):
		with as_user(self.s1):
			first = api.start_test(self.test.name)
			second = api.start_test(self.test.name)
		self.assertEqual(first["attempt"], second["attempt"])
		self.assertEqual(frappe.db.count("Lab Test Attempt", {"test": self.test.name}), 1)

	def test_one_attempt_only_after_submitting(self):
		with as_user(self.s1):
			attempt = api.start_test(self.test.name)["attempt"]
			api.submit_test(attempt)
			with self.assertRaises(AlreadyAttempted):
				api.start_test(self.test.name)
		self.assertEqual(frappe.db.count("Lab Test Attempt", {"test": self.test.name, "student": self.s1}), 1)

	def test_the_database_itself_refuses_a_second_attempt(self):
		with as_user(self.s1):
			api.start_test(self.test.name)
		with self.assertRaises((frappe.DuplicateEntryError, frappe.UniqueValidationError)):
			frappe.get_doc(
				{"doctype": "Lab Test Attempt", "student": self.s1, "test": self.test.name, "status": "In progress"}
			).insert(ignore_permissions=True)

	def test_garbage_test_ids(self):
		with as_user(self.s1):
			for bad in ("", "   ", "nope", "TEST-99999", "x' or '1'='1", None, 5, ["a"]):
				with self.assertRaises((frappe.DoesNotExistError, InvalidAttempt)):
					api.start_test(bad)


class TestSession(AssessCase):
	def start(self, student=None):
		with as_user(student or self.s1):
			return api.start_test(self.test.name)["attempt"]

	def test_session_has_items_and_the_server_clock(self):
		self.start()
		with as_user(self.s1):
			session = api.get_test_session(self.test.name)
		self.assertEqual([i["type"] for i in session["items"]], ["mcq", "code"])
		self.assertIn("server_time_ms", session)
		self.assertIn("deadline_ms", session)
		self.assertFalse(session["finished"])

	def test_session_never_contains_answers_or_solutions(self):
		self.start()
		with as_user(self.s1):
			text = json.dumps(api.get_test_session(self.test.name))
		for secret in ("correct_option", "explanation", "print shows text", "SOLUTION-"):
			self.assertNotIn(secret, text)

	def test_hints_and_tests_are_only_sent_when_allowed(self):
		self.start()
		with as_user(self.s1):
			task = api.get_test_session(self.test.name)["items"][1]["task"]
		self.assertEqual(task["hints"], [])
		self.assertEqual(task["tests"], [])

		open_rules = make_test(self.t1, [self.class1], allow_hints=1, allow_check=1, title="Open rules")
		with as_user(self.s2):
			api.start_test(open_rules.name)
			task = api.get_test_session(open_rules.name)["items"][1]["task"]
		self.assertEqual(len(task["hints"]), 2)
		self.assertTrue(task["tests"])
		self.assertNotIn("SOLUTION-", json.dumps(task))

	def test_session_needs_a_started_attempt(self):
		with as_user(self.s1), self.assertRaises(frappe.DoesNotExistError):
			api.get_test_session(self.test.name)

	def test_nobody_else_gets_my_session(self):
		self.start()
		for student in (self.s2, self.s3, self.s4):
			with as_user(student), self.assertRaises(frappe.DoesNotExistError):
				api.get_test_session(self.test.name)

	def test_session_after_the_deadline_is_closed_and_has_no_questions(self):
		attempt = self.start()
		deadline = frappe.utils.get_datetime(frappe.db.get_value("Lab Test Attempt", attempt, "deadline"))
		with at(deadline + timedelta(seconds=5)), as_user(self.s1):
			session = api.get_test_session(self.test.name)
		self.assertTrue(session["finished"])
		self.assertEqual(session["items"], [])
		self.assertTrue(session["auto_submitted"])


class TestAutosave(AssessCase):
	def setUp(self):
		super().setUp()
		with as_user(self.s1):
			self.attempt = api.start_test(self.test.name)["attempt"]
		self.mcq, self.code = self.ids[1], self.ids[2]

	def answers(self):
		return {a.item: a.answer for a in service.answers_of(self.attempt)}

	def test_save_and_overwrite(self):
		with as_user(self.s1):
			self.assertTrue(api.save_answer(self.attempt, self.code, "print(1)")["saved"])
			api.save_answer(self.attempt, self.code, "print(2)")
			api.save_answer(self.attempt, self.mcq, "1")
			session = api.get_test_session(self.test.name)
		self.assertEqual(self.answers(), {self.code: "print(2)", self.mcq: "1"})
		self.assertEqual(session["answers"][self.code], "print(2)")
		self.assertEqual(frappe.db.count("Lab Test Answer", {"parent": self.attempt}), 2)

	def test_saves_after_the_deadline_are_rejected(self):
		deadline = frappe.utils.get_datetime(frappe.db.get_value("Lab Test Attempt", self.attempt, "deadline"))
		with as_user(self.s1):
			api.save_answer(self.attempt, self.code, "before")
			with at(deadline + timedelta(seconds=1)), self.assertRaises(DeadlinePassed):
				api.save_answer(self.attempt, self.code, "too late")
		self.assertEqual(self.answers()[self.code], "before")
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", self.attempt, "status"), "Marking")
		self.assertTrue(frappe.db.get_value("Lab Test Attempt", self.attempt, "auto_submitted"))

	def test_a_save_exactly_at_the_deadline_still_counts(self):
		deadline = frappe.utils.get_datetime(frappe.db.get_value("Lab Test Attempt", self.attempt, "deadline"))
		with at(deadline), as_user(self.s1):
			self.assertTrue(api.save_answer(self.attempt, self.code, "on time")["saved"])

	def test_saves_after_submit_are_rejected(self):
		with as_user(self.s1):
			api.submit_test(self.attempt)
			with self.assertRaises(DeadlinePassed):
				api.save_answer(self.attempt, self.code, "sneaky")

	def test_other_students_cannot_save_into_my_attempt(self):
		for student in (self.s2, self.s3, self.s4, self.t1):
			with as_user(student), self.assertRaises(frappe.DoesNotExistError):
				api.save_answer(self.attempt, self.code, "hacked")
		self.assertNotIn(self.code, self.answers())

	def test_tampered_ids(self):
		other = make_test(self.t1, [self.class1], title="Another test")
		foreign_item = item_names(other)[2]
		with as_user(self.s1):
			for bad_item in (foreign_item, "nope", "x' or 1=1 --", "../../etc/passwd"):
				with self.assertRaises(frappe.DoesNotExistError):
					api.save_answer(self.attempt, self.code if False else bad_item, "x")
			for bad_attempt in ("nope", "ATT-1", "x' or 1=1 --"):
				with self.assertRaises(frappe.DoesNotExistError):
					api.save_answer(bad_attempt, self.code, "x")
			for bad in (None, 5, ["a"], {"a": 1}):
				with self.assertRaises((InvalidAttempt, frappe.DoesNotExistError)):
					api.save_answer(self.attempt, bad, "x")
		self.assertEqual(self.answers(), {})

	def test_bad_answers(self):
		with as_user(self.s1):
			with self.assertRaises(InvalidAttempt):
				api.save_answer(self.attempt, self.mcq, "7")  # no such option
			with self.assertRaises(InvalidAttempt):
				api.save_answer(self.attempt, self.mcq, "one")
			with self.assertRaises(InvalidAttempt):
				api.save_answer(self.attempt, self.code, "x" * 20_001)
			with self.assertRaises(InvalidAttempt):
				api.save_answer(self.attempt, self.code, {"not": "text"})
			api.save_answer(self.attempt, self.mcq, "")  # clearing an answer is fine
		self.assertEqual(self.answers(), {self.mcq: ""})

	def test_autosave_is_rate_limited(self):
		with mock.patch.dict(frappe.local.conf, {"codelab_answer_save_limit": 3}), as_user(self.s1):
			frappe.cache().delete_keys("codelab:answer-save")
			with self.assertRaises(frappe.TooManyRequestsError):
				for i in range(10):
					api.save_answer(self.attempt, self.code, f"v{i}")

	def test_focus_lost_is_counted_and_never_a_penalty(self):
		with as_user(self.s1):
			api.record_focus_lost(self.attempt)
			self.assertEqual(api.record_focus_lost(self.attempt)["focus_lost_count"], 2)
		with as_user(self.s2), self.assertRaises(frappe.DoesNotExistError):
			api.record_focus_lost(self.attempt)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", self.attempt, "focus_lost_count"), 2)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", self.attempt, "status"), "In progress")


class TestSubmitAndAutoSubmit(AssessCase):
	def setUp(self):
		super().setUp()
		with as_user(self.s1):
			self.attempt = api.start_test(self.test.name)["attempt"]

	def test_submit_scores_multiple_choice_and_waits_for_code(self):
		with as_user(self.s1):
			api.save_answer(self.attempt, self.ids[1], "1")
			api.save_answer(self.attempt, self.ids[2], "print('hi')")
			result = api.submit_test(self.attempt)
		self.assertEqual(result["status"], "Marking")  # no marker: the code answer waits
		self.assertFalse(result["auto_submitted"])
		rows = {a.item: a for a in service.answers_of(self.attempt)}
		self.assertEqual(rows[self.ids[1]].final_score, 2)
		self.assertIsNone(rows[self.ids[2]].final_score)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", self.attempt, "total_score"), 2)

	def test_wrong_and_missing_answers_score_zero_and_unanswered_code_is_final(self):
		with as_user(self.s1):
			api.save_answer(self.attempt, self.ids[1], "0")
			result = api.submit_test(self.attempt)
		self.assertEqual(result["status"], "Marked")  # nothing for the marker to do
		a = frappe.db.get_value("Lab Test Attempt", self.attempt, ["total_score", "percentage"], as_dict=True)
		self.assertEqual((a.total_score, a.percentage), (0, 0))
		self.assertEqual(len(service.answers_of(self.attempt)), 2)  # a row for every item

	def test_submit_is_idempotent(self):
		with as_user(self.s1):
			first = api.submit_test(self.attempt)
			second = api.submit_test(self.attempt)
		self.assertEqual(first["status"], second["status"])
		self.assertEqual(first["submitted_at"], second["submitted_at"])

	def test_submitting_after_the_deadline_counts_as_auto_submitted_at_the_deadline(self):
		deadline = frappe.utils.get_datetime(frappe.db.get_value("Lab Test Attempt", self.attempt, "deadline"))
		with as_user(self.s1):
			api.save_answer(self.attempt, self.ids[1], "1")
			with at(deadline + timedelta(minutes=3)):
				result = api.submit_test(self.attempt)
		self.assertTrue(result["auto_submitted"])
		self.assertEqual(frappe.utils.get_datetime(result["submitted_at"]), deadline)

	def test_nobody_else_can_submit_my_attempt(self):
		for student in (self.s2, self.s3, self.t1):
			with as_user(student), self.assertRaises(frappe.DoesNotExistError):
				api.submit_test(self.attempt)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", self.attempt, "status"), "In progress")

	def test_the_scheduler_auto_submits_overdue_attempts(self):
		with as_user(self.s2):
			other = api.start_test(self.test.name)["attempt"]
			api.save_answer(other, self.ids[1], "1")
		deadline = frappe.utils.get_datetime(frappe.db.get_value("Lab Test Attempt", other, "deadline"))
		with at(deadline - timedelta(seconds=1)):
			scheduler.auto_submit_overdue()
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", other, "status"), "In progress")
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", self.attempt, "status"), "In progress")
		with at(deadline + timedelta(seconds=1)):
			scheduler.auto_submit_overdue()
		row = frappe.db.get_value("Lab Test Attempt", other, ["status", "auto_submitted", "total_score"], as_dict=True)
		self.assertEqual(row.status, "Marked")
		self.assertTrue(row.auto_submitted)
		self.assertEqual(row.total_score, 2)

	def test_the_scheduler_refreshes_stored_statuses(self):
		frappe.db.set_value("Lab Test", self.test.name, "status", "Scheduled")
		scheduler.refresh_statuses()
		self.assertEqual(frappe.db.get_value("Lab Test", self.test.name, "status"), "Open")


class TestResults(AssessCase):
	def finish(self, release, mcq="1", code="print('hi')"):
		test = make_test(self.t1, [self.class1], release=release, title=f"Result {release}")
		ids = item_names(test)
		with as_user(self.s1):
			attempt = api.start_test(test.name)["attempt"]
			if mcq:
				api.save_answer(attempt, ids[1], mcq)
			if code:
				api.save_answer(attempt, ids[2], code)
			api.submit_test(attempt)
		return test, attempt, ids

	def result(self, attempt, student=None):
		with as_user(student or self.s1):
			return api.get_test_result(attempt)

	def mark_code(self, attempt, ids, score):
		answer = next(a.name for a in service.answers_of(attempt) if a.item == ids[2])
		with as_user(self.t1):
			api.override_score(answer, score, "ok")

	def test_not_visible_until_released_by_the_window_closing(self):
		test, attempt, ids = self.finish("After test window closes", code="")
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", attempt, "released"), 0)
		with self.assertRaises(ResultNotReleased):
			self.result(attempt)
		end = frappe.utils.get_datetime(test.end_datetime)
		with at(end + timedelta(minutes=1)):
			scheduler.release_due()
			result = self.result(attempt)
		self.assertEqual(result["total_score"], 2)

	def test_immediately_after_submit_waits_only_for_marking(self):
		test, attempt, ids = self.finish("Immediately after submit")
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", attempt, "released"), 1)
		with self.assertRaises(ResultNotReleased) as caught:
			self.result(attempt)  # the code answer is not marked yet
		self.assertIn("marked", str(caught.exception))
		self.mark_code(attempt, ids, 3)
		result = self.result(attempt)
		self.assertEqual((result["total_score"], result["max_score"], result["percentage"], result["passed"]), (5, 5, 100.0, True))

	def test_manual_release_only_by_the_teacher(self):
		test, attempt, ids = self.finish("Manual")
		self.mark_code(attempt, ids, 1)
		end = frappe.utils.get_datetime(test.end_datetime)
		with at(end + timedelta(days=1)):
			scheduler.release_due()
			with self.assertRaises(ResultNotReleased):
				self.result(attempt)
		with as_user(self.t1):
			self.assertEqual(api.release_results(test.name)["released"], 1)
		self.assertEqual(self.result(attempt)["total_score"], 3)

	def test_a_result_shows_correct_answers_and_feedback_but_no_solution(self):
		test, attempt, ids = self.finish("Immediately after submit", mcq="0")
		self.mark_code(attempt, ids, 2)
		result = self.result(attempt)
		mcq, code = result["items"]
		self.assertEqual((mcq["correct_option"], mcq["explanation"], mcq["score"]), (1, "print shows text on the screen.", 0))
		self.assertEqual(code["score"], 2)
		self.assertEqual(code["teacher_comment"], "ok")
		self.assertNotIn("SOLUTION-", json.dumps(result))

	def test_feedback_never_carries_expected_data(self):
		test, attempt, ids = self.finish("Immediately after submit")
		row = next(a.name for a in service.answers_of(attempt) if a.item == ids[2])
		details = {"tests_passed": 1, "tests_total": 2, "tests": [{"label": "Prints hi", "pass": True, "expected": "SECRET", "stdout": "SECRET"}], "expected": "SECRET"}
		frappe.db.set_value("Lab Test Answer", row, {"auto_details": json.dumps(details), "answer": "print(1)"})
		self.mark_code(attempt, ids, 1)
		feedback = self.result(attempt)["items"][1]["feedback"]
		self.assertEqual(feedback["tests"], [{"label": "Prints hi", "pass": True}])
		self.assertNotIn("SECRET", json.dumps(self.result(attempt)))

	def test_other_students_cannot_read_my_result(self):
		test, attempt, ids = self.finish("Immediately after submit")
		self.mark_code(attempt, ids, 1)
		for student in (self.s2, self.s3, self.s4, self.t1):
			with self.assertRaises(frappe.DoesNotExistError):
				self.result(attempt, student)

	def test_a_result_is_not_available_while_the_test_is_running(self):
		with as_user(self.s2):
			attempt = api.start_test(self.test.name)["attempt"]
			with self.assertRaises(ResultNotReleased):
				api.get_test_result(attempt)

	def test_upcoming_states_follow_the_attempt(self):
		test, attempt, ids = self.finish("Immediately after submit")
		with as_user(self.s1):
			state = {t["id"]: t["state"] for t in api.get_upcoming_tests()["tests"]}[test.name]
		self.assertEqual(state, "submitted")
		self.mark_code(attempt, ids, 3)
		with as_user(self.s1):
			card = {t["id"]: t for t in api.get_upcoming_tests()["tests"]}[test.name]
		self.assertEqual(card["state"], "result_available")
		self.assertEqual(card["result"]["percentage"], 100.0)


class TestHttpAccess(AssessCase):
	def test_methods_are_whitelisted_and_post_only_where_they_change_things(self):
		for name in ("start_test", "save_answer", "submit_test", "record_focus_lost"):
			self.assertIn(getattr(api, name), frappe.whitelisted)
			self.assertEqual(frappe.allowed_http_methods_for_whitelisted_func[getattr(api, name)], ["POST"])
		for name in ("get_upcoming_tests", "get_test_intro", "get_test_session", "get_test_result"):
			self.assertIn(getattr(api, name), frappe.whitelisted)
			self.assertTrue(getattr(api, name) in frappe.whitelisted)

	def test_student_methods_refuse_users_without_a_code_lab_role(self):
		from codelab.tests.utils import make_user

		nobody = make_user("as.nobody@codelab.test", roles=[])
		with as_user(nobody), self.assertRaises(frappe.PermissionError):
			api.get_upcoming_tests()
