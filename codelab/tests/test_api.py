import json

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.exceptions import InvalidAttempt
from codelab.tests.utils import (
	as_user,
	make_class,
	make_lesson,
	make_student,
	make_teacher,
	make_user,
	prepare,
)


def attempt(user, lesson="api-lesson", task="task1", passed=2, total=2, code="print('hello')", **kw):
	with as_user(user):
		return api.save_attempt(lesson, task, code, passed, total, **kw)


class ApiTestCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.lesson = make_lesson("api-lesson")
		cls.hidden = make_lesson("api-hidden", published=0)
		cls.s1 = make_student("api.s1@codelab.test")
		cls.s2 = make_student("api.s2@codelab.test")
		cls.t1 = make_teacher("api.t1@codelab.test")
		cls.t2 = make_teacher("api.t2@codelab.test")
		cls.nobody = make_user("api.nobody@codelab.test", roles=[])
		cls.admin = make_user("api.admin@codelab.test", roles=["System Manager"])

	def setUp(self):
		frappe.db.savepoint("api_test")
		self.addCleanup(frappe.db.rollback, save_point="api_test")
		self.addCleanup(frappe.set_user, "Administrator")


class TestAccess(ApiTestCase):
	def test_guest_gets_401_everywhere(self):
		calls = [
			lambda: api.get_session_info(),
			lambda: api.get_tracks(),
			lambda: api.list_lessons(),
			lambda: api.get_lesson("api-lesson"),
			lambda: api.get_my_progress(),
			lambda: api.save_attempt("api-lesson", "task1", "x", 1, 2),
			lambda: api.reveal_solution("api-lesson", "task1"),
			lambda: api.get_my_classes(),
			lambda: api.import_lessons(),
		]
		with as_user("Guest"):
			for call in calls:
				self.assertRaises(frappe.AuthenticationError, call)
		self.assertEqual(frappe.AuthenticationError.http_status_code, 401)

	def test_user_without_a_codelab_role_gets_403(self):
		with as_user(self.nobody):
			self.assertRaises(frappe.PermissionError, api.get_tracks)
			self.assertRaises(frappe.PermissionError, api.save_attempt, "api-lesson", "task1", "x", 1, 2)

	def test_import_is_admin_only(self):
		for user in (self.s1, self.t1):
			with as_user(user):
				self.assertRaises(frappe.PermissionError, api.import_lessons)

	def test_classes_are_for_teachers_and_admins(self):
		with as_user(self.s1):
			self.assertRaises(frappe.PermissionError, api.get_my_classes)

	def test_session_info(self):
		with as_user(self.s1):
			info = api.get_session_info()
		self.assertEqual(info["user"], self.s1)
		self.assertEqual(info["roles"], ["Code Lab Student"])
		self.assertTrue(info["csrf_token"])


class TestLessons(ApiTestCase):
	def test_lessons_come_back_without_solutions(self):
		with as_user(self.s1):
			everything = json.dumps([api.get_tracks(), api.list_lessons(), api.get_lesson("api-lesson")])
		self.assertNotIn("SOLUTION-", everything)
		self.assertNotIn('"solution"', everything)

	def test_get_lesson_shape_has_tests_and_hints(self):
		with as_user(self.s1):
			lesson = api.get_lesson("api-lesson")
		self.assertEqual(lesson["id"], "api-lesson")
		self.assertEqual(lesson["runtime"], "python")
		self.assertEqual(lesson["track"], "Python")
		self.assertEqual([t["id"] for t in lesson["tasks"]], ["task1", "task2"])
		self.assertEqual(len(lesson["tasks"][0]["tests"]), 2)
		self.assertEqual(lesson["tasks"][0]["hints"], ["hint one", "hint two"])

	def test_unpublished_lessons_are_hidden(self):
		with as_user(self.s1):
			ids = [x["id"] for x in api.list_lessons()]
			self.assertIn("api-lesson", ids)
			self.assertNotIn("api-hidden", ids)
			self.assertRaises(frappe.DoesNotExistError, api.get_lesson, "api-hidden")
			self.assertRaises(frappe.DoesNotExistError, api.get_lesson, "no-such-lesson")

	def test_list_lessons_filters_by_track(self):
		with as_user(self.s1):
			self.assertIn("api-lesson", [x["id"] for x in api.list_lessons(track="python")])
			self.assertEqual(api.list_lessons(track="nothing"), [])
			self.assertTrue(any(t["slug"] == "python" for t in api.get_tracks()))

	def test_web_lessons_use_json_starters(self):
		make_lesson("api-web", runtime="web", track="web", starter=json.dumps({"html": "<h1>x</h1>", "css": "", "js": ""}))
		with as_user(self.s1):
			self.assertEqual(api.get_lesson("api-web")["starter"], {"html": "<h1>x</h1>", "css": "", "js": ""})


class TestSaveAttempt(ApiTestCase):
	def test_saves_attempt_and_creates_progress(self):
		result = attempt(self.s1, passed=1, total=2, hints_used=1, time_spent_seconds=30)
		self.assertFalse(result["passed"])
		self.assertEqual(result["progress"]["status"], "In progress")
		self.assertEqual(result["progress"]["attempts"], 1)
		doc = frappe.get_doc("Lab Task Attempt", result["attempt"])
		self.assertEqual((doc.student, doc.lesson, doc.task_id, doc.code), (self.s1, "api-lesson", "task1", "print('hello')"))
		self.assertEqual((doc.tests_passed, doc.tests_total, doc.hints_used, doc.time_spent_seconds), (1, 2, 1, 30))

	def test_passed_is_computed_and_client_flag_ignored(self):
		with as_user(self.s1):
			failing = frappe.call(api.save_attempt, lesson_id="api-lesson", task_id="task1", code="x", tests_passed=1, tests_total=2, passed=1)
		self.assertFalse(failing["passed"])
		self.assertEqual(failing["progress"]["status"], "In progress")
		passing = attempt(self.s1, passed=2, total=2)
		self.assertTrue(passing["passed"])
		self.assertEqual(passing["progress"]["status"], "Completed")

	def test_progress_is_upserted_not_duplicated(self):
		attempt(self.s1, passed=0, hints_used=1, time_spent_seconds=10)
		attempt(self.s1, passed=1, hints_used=2, time_spent_seconds=20)
		first_pass = attempt(self.s1, passed=2, hints_used=1, time_spent_seconds=5)
		later = attempt(self.s1, passed=0, hints_used=0, time_spent_seconds=5)

		rows = frappe.get_all("Lab Task Progress", filters={"student": self.s1, "lesson": "api-lesson", "task_id": "task1"}, fields=["*"])
		self.assertEqual(len(rows), 1)
		row = rows[0]
		self.assertEqual(row.attempts, 4)
		self.assertEqual(row.best_tests_passed, 2)
		self.assertEqual(row.hints_used, 2)  # highest value seen
		self.assertEqual(row.time_spent_seconds, 40)  # sum of the deltas
		self.assertEqual(row.status, "Completed")  # a later failing attempt does not undo it
		self.assertEqual(str(row.first_passed_on), first_pass["progress"]["first_passed_on"])
		self.assertEqual(later["progress"]["first_passed_on"], first_pass["progress"]["first_passed_on"])
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"student": self.s1, "task_id": "task1"}), 4)

	def test_progress_is_per_student_and_per_task(self):
		attempt(self.s1, task="task1")
		attempt(self.s1, task="task2")
		attempt(self.s2, task="task1")
		self.assertEqual(frappe.db.count("Lab Task Progress", {"lesson": "api-lesson"}), 3)

	def test_duplicate_progress_rows_are_refused_by_the_database(self):
		attempt(self.s1)
		dup = frappe.get_doc({"doctype": "Lab Task Progress", "student": self.s1, "lesson": "api-lesson", "task_id": "task1"})
		self.assertRaises((frappe.DuplicateEntryError, frappe.UniqueValidationError), dup.insert, ignore_permissions=True)

	def test_tampered_tests_total_is_refused(self):
		for total in (1, 3, 99, 0):
			with self.assertRaises(InvalidAttempt):
				attempt(self.s1, passed=0, total=total)
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"student": self.s1}), 0)

	def test_out_of_range_values_are_refused(self):
		bad = [
			dict(passed=3, total=2),
			dict(passed=-1, total=2),
			dict(passed="two", total=2),
			dict(passed=1.5, total=2),
			dict(passed=True, total=2),
			dict(passed="--1", total=2),
			dict(passed=2, total=2, hints_used=-1),
			dict(passed=2, total=2, hints_used=3),  # the task only has 2 hints
			dict(passed=2, total=2, time_spent_seconds=-1),
			dict(passed=2, total=2, time_spent_seconds=4 * 3600 + 1),
			dict(passed=2, total=2, time_spent_seconds="abc"),
		]
		for kwargs in bad:
			with self.assertRaises(InvalidAttempt, msg=str(kwargs)):
				attempt(self.s1, **kwargs)
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"student": self.s1}), 0)
		self.assertEqual(frappe.db.count("Lab Task Progress", {"student": self.s1}), 0)

	def test_string_numbers_from_a_form_post_are_accepted(self):
		result = attempt(self.s1, passed="2", total="2", hints_used="1", time_spent_seconds="12")
		self.assertTrue(result["passed"])

	def test_unpublished_missing_lesson_or_task_is_refused(self):
		with as_user(self.s1):
			self.assertRaises(frappe.DoesNotExistError, api.save_attempt, "api-hidden", "task1", "x", 1, 2)
			self.assertRaises(frappe.DoesNotExistError, api.save_attempt, "nope", "task1", "x", 1, 2)
			self.assertRaises(frappe.DoesNotExistError, api.save_attempt, "api-lesson", "task99", "x", 1, 2)
			self.assertRaises(InvalidAttempt, api.save_attempt, "", "task1", "x", 1, 2)
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"student": self.s1}), 0)

	def test_oversized_code_is_refused_and_limit_is_accepted(self):
		with self.assertRaises(InvalidAttempt):
			attempt(self.s1, code="x" * 20_001)
		ok = attempt(self.s1, code="x" * 20_000)
		self.assertTrue(ok["attempt"])
		with self.assertRaises(InvalidAttempt):
			attempt(self.s1, code=["not", "text"])

	def test_code_is_stored_exactly_as_sent(self):
		# Frappe's HTML sanitiser would close tags and drop scripts in a plain Long Text field.
		code = "<h1>Hello\n<script>alert(1)</script>\n<p onclick='x'>a < b && c > d"
		result = attempt(self.s1, code=code)
		self.assertEqual(frappe.db.get_value("Lab Task Attempt", result["attempt"], "code"), code)

	def test_the_student_is_always_the_session_user(self):
		# There is no way to pass another student's name.
		with as_user(self.s1):
			result = frappe.call(api.save_attempt, lesson_id="api-lesson", task_id="task1", code="x", tests_passed=2, tests_total=2, student=self.s2)
		self.assertEqual(frappe.db.get_value("Lab Task Attempt", result["attempt"], "student"), self.s1)

	def test_retry_with_same_client_id_is_not_stored_twice(self):
		first = attempt(self.s1, client_id="abc-123", time_spent_seconds=10)
		again = attempt(self.s1, client_id="abc-123", time_spent_seconds=10)
		self.assertEqual(first["attempt"], again["attempt"])
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"student": self.s1}), 1)
		self.assertEqual(again["progress"]["attempts"], 1)
		self.assertEqual(again["progress"]["time_spent_seconds"], 10)

	def test_same_client_id_from_another_student_is_a_new_attempt(self):
		attempt(self.s1, client_id="shared")
		attempt(self.s2, client_id="shared")
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"lesson": "api-lesson"}), 2)


class TestRateLimit(ApiTestCase):
	def limit(self, limit, seconds=60):
		old = frappe.conf.get("codelab_attempt_rate_limit")
		frappe.conf.codelab_attempt_rate_limit = {"limit": limit, "seconds": seconds}
		self.addCleanup(lambda: frappe.conf.update({"codelab_attempt_rate_limit": old}))

	def test_per_user_limit(self):
		self.limit(3)
		for _ in range(3):
			attempt(self.s1, passed=0)
		with self.assertRaises(frappe.TooManyRequestsError):
			attempt(self.s1, passed=0)
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"student": self.s1}), 3)
		self.assertEqual(frappe.TooManyRequestsError.http_status_code, 429)

	def test_one_users_limit_does_not_affect_another(self):
		self.limit(1)
		attempt(self.s1)
		self.assertRaises(frappe.TooManyRequestsError, attempt, self.s1)
		self.assertTrue(attempt(self.s2)["attempt"])

	def test_old_attempts_leave_the_window(self):
		self.limit(1, seconds=60)
		first = attempt(self.s1)
		frappe.db.set_value("Lab Task Attempt", first["attempt"], "attempted_on", "2020-01-01 00:00:00", update_modified=False)
		self.assertTrue(attempt(self.s1)["attempt"])

	def test_retry_of_a_stored_attempt_is_not_rate_limited(self):
		self.limit(1)
		first = attempt(self.s1, client_id="same")
		self.assertEqual(attempt(self.s1, client_id="same")["attempt"], first["attempt"])


class TestRevealSolution(ApiTestCase):
	def test_needs_an_attempt_first(self):
		with as_user(self.s1):
			self.assertRaises(frappe.PermissionError, api.reveal_solution, "api-lesson", "task1")
		self.assertFalse(frappe.db.exists("Lab Task Progress", {"student": self.s1}))

	def test_attempt_on_another_task_or_by_another_student_does_not_count(self):
		attempt(self.s2, task="task1")
		attempt(self.s1, task="task2")
		with as_user(self.s1):
			self.assertRaises(frappe.PermissionError, api.reveal_solution, "api-lesson", "task1")

	def test_returns_solution_marks_progress_and_logs(self):
		attempt(self.s1, passed=0)
		with as_user(self.s1):
			result = api.reveal_solution("api-lesson", "task1")
		self.assertEqual(result["solution"], "SOLUTION-task1")
		progress = frappe.get_doc("Lab Task Progress", {"student": self.s1, "lesson": "api-lesson", "task_id": "task1"})
		self.assertTrue(progress.solution_viewed)
		self.assertEqual(progress.status, "In progress")
		comments = frappe.get_all("Comment", filters={"reference_doctype": "Lab Task Progress", "reference_name": progress.name, "comment_type": "Info"})
		self.assertEqual(len(comments), 1)

		later = attempt(self.s1, passed=2)
		self.assertTrue(frappe.db.get_value("Lab Task Attempt", later["attempt"], "solution_viewed"))
		self.assertTrue(later["progress"]["solution_viewed"])

	def test_unpublished_lesson_has_no_solution_endpoint(self):
		with as_user(self.s1):
			self.assertRaises(frappe.DoesNotExistError, api.reveal_solution, "api-hidden", "task1")


class TestProgressAndClasses(ApiTestCase):
	def test_get_my_progress_is_per_user(self):
		attempt(self.s1, task="task1", passed=2)
		attempt(self.s1, task="task2", passed=1)
		attempt(self.s2, task="task1", passed=0)
		with as_user(self.s1):
			mine = api.get_my_progress()
		lesson = mine["api-lesson"]
		self.assertEqual(lesson["tasks"]["task1"]["status"], "Completed")
		self.assertEqual(lesson["tasks"]["task2"]["status"], "In progress")
		self.assertEqual((lesson["completed_tasks"], lesson["total_tasks"], lesson["status"]), (1, 2, "In progress"))
		attempt(self.s1, task="task2", passed=2)
		with as_user(self.s1):
			self.assertEqual(api.get_my_progress()["api-lesson"]["status"], "Completed")
		with as_user(self.s2):
			theirs = api.get_my_progress()
		self.assertEqual(theirs["api-lesson"]["tasks"]["task1"]["status"], "In progress")
		self.assertNotIn("task2", theirs["api-lesson"]["tasks"])

	def test_no_progress_gives_empty_dict(self):
		with as_user(self.s1):
			self.assertEqual(api.get_my_progress(), {})

	def test_teacher_sees_only_own_classes_with_counts(self):
		a = make_class("Own", self.t1, [self.s1, self.s2])
		b = make_class("Other", self.t2, [self.s1])
		with as_user(self.t1):
			classes = api.get_my_classes()
		self.assertEqual([c["name"] for c in classes], [a])
		self.assertEqual(classes[0]["student_count"], 2)
		with as_user(self.t2):
			self.assertEqual([c["name"] for c in api.get_my_classes()], [b])
		with as_user(self.admin):
			names = {c["name"] for c in api.get_my_classes()}
		self.assertTrue({a, b} <= names)
