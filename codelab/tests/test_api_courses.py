"""get_session, get_courses, get_course, get_home and the teacher endpoints.

The rules checked on every endpoint: login required (401), a Code Lab role required (403), no solution
fields anywhere, and a student only ever receives their own data.
"""

import json

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import add_to_date, now_datetime

from codelab import api
from codelab.institutes import handle_for
from codelab.tests.utils import (
	as_user,
	make_class,
	make_course,
	make_lesson,
	make_student,
	make_teacher,
	make_user,
	prepare,
)


def attempt(user, lesson, task, passed=2, total=2):
	with as_user(user):
		return api.save_attempt(lesson, task, "print('hello')", passed, total)


def complete(user, lesson, tasks=("task1", "task2")):
	for task in tasks:
		attempt(user, lesson, task)


def by_slug(rows, slug):
	return next(r for r in rows if r["slug"] == slug)


class CoursesTestCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.course = make_course("cx-main", sequence=1001)
		cls.other_course = make_course("cx-other", sequence=1002)
		cls.hidden_course = make_course("cx-hidden", published=0, sequence=1003)
		cls.empty_course = make_course("cx-empty", sequence=1004)
		# two lessons of two tasks in the main course; written out of order on purpose
		make_lesson("cx-l2", course="cx-main", sequence_in_course=2)
		make_lesson("cx-l1", course="cx-main", sequence_in_course=1)
		make_lesson("cx-l3", course="cx-other", sequence_in_course=1)
		make_lesson("cx-draft", course="cx-main", sequence_in_course=3, published=0)
		make_lesson("cx-in-hidden", course="cx-hidden", sequence_in_course=1)
		cls.s1 = make_student("cx.s1@codelab.test")
		cls.s2 = make_student("cx.s2@codelab.test")
		cls.s3 = make_student("cx.s3@codelab.test")
		cls.t1 = make_teacher("cx.t1@codelab.test")
		cls.t2 = make_teacher("cx.t2@codelab.test")
		cls.admin = make_user("cx.admin@codelab.test", roles=["System Manager"])
		cls.nobody = make_user("cx.nobody@codelab.test", roles=[])

	def setUp(self):
		frappe.db.savepoint("cx_test")
		self.addCleanup(frappe.db.rollback, save_point="cx_test")
		self.addCleanup(frappe.set_user, "Administrator")

	def assertNoSolutions(self, *payloads):
		text = json.dumps(payloads, default=str)
		self.assertNotIn("SOLUTION-", text)
		self.assertNotIn('"solution', text)


class TestAccessRules(CoursesTestCase):
	STUDENT_CALLS = {
		"get_session": lambda: api.get_session(),
		"get_courses": lambda: api.get_courses(),
		"get_course": lambda: api.get_course("cx-main"),
		"get_home": lambda: api.get_home(),
	}
	TEACHER_CALLS = {
		"get_my_classes": lambda: api.get_my_classes(),
		"get_class_overview": lambda: api.get_class_overview("CLASS-NOPE"),
		"get_student_attempts": lambda: api.get_student_attempts("CLASS-NOPE", "x@y.test"),
		"get_attempt_code": lambda: api.get_attempt_code("NOPE"),
	}

	def test_guests_get_401(self):
		with as_user("Guest"):
			for name, call in {**self.STUDENT_CALLS, **self.TEACHER_CALLS}.items():
				with self.assertRaises(frappe.AuthenticationError, msg=name):
					call()

	def test_users_without_a_code_lab_role_get_403(self):
		with as_user(self.nobody):
			for name, call in {**self.STUDENT_CALLS, **self.TEACHER_CALLS}.items():
				with self.assertRaises(frappe.PermissionError, msg=name):
					call()

	def test_students_cannot_use_the_teacher_endpoints(self):
		with as_user(self.s1):
			for name, call in self.TEACHER_CALLS.items():
				with self.assertRaises(frappe.PermissionError, msg=name):
					call()

	def test_teachers_and_admins_can_use_the_student_endpoints_too(self):
		for user in (self.t1, self.admin):
			with as_user(user):
				for call in self.STUDENT_CALLS.values():
					call()


class TestGetSession(CoursesTestCase):
	def test_shape_and_roles(self):
		cases = [
			(self.s1, "student", ["Code Lab Student"]),
			(self.t1, "teacher", ["Code Lab Teacher"]),
			(self.admin, "admin", ["System Manager"]),
		]
		for user, role, roles in cases:
			with as_user(user):
				info = api.get_session()
			self.assertEqual(set(info), {"user", "full_name", "roles", "role", "image", "language", "platform_admin", "institute", "institutes", "must_change_password"})
			self.assertEqual((info["user"], info["role"], info["roles"]), (user, role, roles))
			self.assertTrue(info["full_name"])

	def test_the_built_in_administrator_is_an_admin(self):
		with as_user("Administrator"):
			self.assertEqual(api.get_session()["role"], "admin")

	def test_a_teacher_who_is_also_a_student_is_a_teacher(self):
		both = make_user("cx.both@codelab.test", roles=["Code Lab Teacher", "Code Lab Student"])
		with as_user(both):
			self.assertEqual(api.get_session()["role"], "teacher")

	def test_image_is_the_users_picture_or_none(self):
		with as_user(self.s1):
			self.assertIsNone(api.get_session()["image"])
		frappe.db.set_value("User", self.s1, "user_image", "/files/me.png")
		with as_user(self.s1):
			self.assertEqual(api.get_session()["image"], "/files/me.png")

	def test_it_has_no_csrf_token_or_secrets(self):
		with as_user(self.s1):
			self.assertNotIn("csrf_token", api.get_session())


class TestGetCourses(CoursesTestCase):
	def test_lists_published_courses_that_have_published_lessons(self):
		with as_user(self.s1):
			slugs = [c["slug"] for c in api.get_courses()]
		self.assertIn("cx-main", slugs)
		self.assertIn("cx-other", slugs)
		self.assertNotIn("cx-hidden", slugs)  # unpublished
		self.assertNotIn("cx-empty", slugs)  # nothing to learn yet
		self.assertLess(slugs.index("cx-main"), slugs.index("cx-other"))  # by sequence

	def test_shape_and_counts(self):
		with as_user(self.s1):
			course = by_slug(api.get_courses(), "cx-main")
		expected = {
			"slug", "title", "description", "grade_band", "category", "icon", "accent_color", "estimated_hours",
			"sequence", "lesson_count", "completed_lessons", "task_count", "completed_tasks", "percent", "status",
			"next_lesson_id", "curriculum_tags", "learning_objectives",
		}  # fmt: skip
		self.assertEqual(set(course), expected)
		self.assertEqual((course["lesson_count"], course["task_count"]), (2, 4))  # the draft lesson is not counted
		self.assertEqual((course["completed_tasks"], course["percent"], course["status"]), (0, 0, "Not started"))
		self.assertEqual(course["icon"], "code")
		self.assertEqual(course["accent_color"], "blue")

	def test_progress_is_this_students_own(self):
		complete(self.s1, "cx-l1", ("task1",))
		with as_user(self.s1):
			mine = by_slug(api.get_courses(), "cx-main")
		with as_user(self.s2):
			theirs = by_slug(api.get_courses(), "cx-main")
		self.assertEqual((mine["completed_tasks"], mine["percent"], mine["status"]), (1, 25, "In progress"))
		self.assertEqual((theirs["completed_tasks"], theirs["percent"], theirs["status"]), (0, 0, "Not started"))

	def test_a_finished_course_is_100_percent(self):
		complete(self.s1, "cx-l1")
		complete(self.s1, "cx-l2")
		with as_user(self.s1):
			course = by_slug(api.get_courses(), "cx-main")
		self.assertEqual((course["percent"], course["status"], course["completed_lessons"]), (100, "Completed", 2))

	def test_failed_attempts_do_not_count_as_completed(self):
		attempt(self.s1, "cx-l1", "task1", passed=1)
		with as_user(self.s1):
			course = by_slug(api.get_courses(), "cx-main")
		self.assertEqual((course["completed_tasks"], course["status"]), (0, "In progress"))

	def test_no_solutions_and_no_other_students(self):
		complete(self.s2, "cx-l1")
		with as_user(self.s1):
			payload = api.get_courses()
		self.assertNoSolutions(payload)
		self.assertNotIn(self.s2, json.dumps(payload))

	def test_a_lesson_that_lost_a_task_cannot_exceed_100_percent(self):
		complete(self.s1, "cx-l1")
		lesson = frappe.get_doc("Lab Lesson", "cx-l1")
		lesson.tasks = lesson.tasks[:1]  # task2 is removed, its progress row stays
		lesson.save(ignore_permissions=True)
		with as_user(self.s1):
			course = by_slug(api.get_courses(), "cx-main")
		self.assertEqual(course["task_count"], 3)
		self.assertEqual(course["completed_tasks"], 1)


class TestGetCourse(CoursesTestCase):
	def get(self, user, slug="cx-main"):
		with as_user(user):
			return api.get_course(slug)

	def test_lessons_are_in_course_order_with_counts(self):
		course = self.get(self.s1)
		self.assertEqual([x["id"] for x in course["lessons"]], ["cx-l1", "cx-l2"])  # not the draft
		first = course["lessons"][0]
		self.assertEqual(
			set(first),
			{"id", "title", "grade", "runtime", "sequence", "task_count", "completed_tasks", "percent", "status", "last_attempt_on", "teacher_review_recommended", "learning_objectives", "curriculum_tags"},
		)
		self.assertFalse(first["teacher_review_recommended"])
		self.assertEqual((first["task_count"], first["completed_tasks"], first["status"]), (2, 0, "Not started"))
		self.assertEqual(course["slug"], "cx-main")
		self.assertEqual(course["lesson_count"], 2)

	def test_status_per_lesson_and_the_lesson_to_continue(self):
		self.assertEqual(self.get(self.s1)["next_lesson_id"], "cx-l1")
		self.assertFalse(self.get(self.s1)["started"])

		attempt(self.s1, "cx-l1", "task1")
		course = self.get(self.s1)
		self.assertEqual([x["status"] for x in course["lessons"]], ["In progress", "Not started"])
		self.assertEqual(course["next_lesson_id"], "cx-l1")
		self.assertTrue(course["started"])

		attempt(self.s1, "cx-l1", "task2")
		course = self.get(self.s1)
		self.assertEqual([x["status"] for x in course["lessons"]], ["Completed", "Not started"])
		self.assertEqual(course["next_lesson_id"], "cx-l2")

		complete(self.s1, "cx-l2")
		course = self.get(self.s1)
		self.assertEqual(course["status"], "Completed")
		self.assertIsNone(course["next_lesson_id"])

	def test_a_failed_attempt_makes_the_lesson_in_progress(self):
		attempt(self.s1, "cx-l2", "task1", passed=0)
		course = self.get(self.s1)
		self.assertEqual(course["lessons"][1]["status"], "In progress")
		self.assertEqual(course["next_lesson_id"], "cx-l2")

	def test_unpublished_and_unknown_courses_look_the_same(self):
		for slug in ("cx-hidden", "no-such-course"):
			with self.assertRaises(frappe.DoesNotExistError):
				self.get(self.s1, slug)

	def test_an_empty_course_page_still_opens(self):
		course = self.get(self.s1, "cx-empty")
		self.assertEqual((course["lessons"], course["next_lesson_id"]), ([], None))

	def test_progress_is_not_shared_between_students(self):
		complete(self.s2, "cx-l1")
		course = self.get(self.s1)
		self.assertEqual({x["status"] for x in course["lessons"]}, {"Not started"})
		self.assertEqual(self.get(self.s2)["lessons"][0]["status"], "Completed")

	def test_no_solutions_and_no_other_students(self):
		complete(self.s2, "cx-l1")
		payload = self.get(self.s1)
		self.assertNoSolutions(payload)
		self.assertNotIn(self.s2, json.dumps(payload))

	def test_a_blank_slug_is_refused(self):
		with self.assertRaises(frappe.ValidationError):
			self.get(self.s1, "  ")


class TestGetHome(CoursesTestCase):
	def home(self, user=None):
		with as_user(user or self.s1):
			return api.get_home()

	def test_a_new_student_gets_empty_but_complete_data(self):
		home = self.home()
		self.assertEqual(
			set(home),
			{"continue_learning", "course_progress", "recent_results", "weekly_activity", "total_completed_tasks", "streak_days", "upcoming_tests"},
		)
		self.assertIsNone(home["continue_learning"])
		self.assertEqual((home["course_progress"], home["recent_results"], home["upcoming_tests"]), ([], [], []))
		self.assertEqual((home["total_completed_tasks"], home["streak_days"]), (0, 0))
		self.assertEqual(len(home["weekly_activity"]), 7)
		self.assertEqual(sum(d["attempts"] for d in home["weekly_activity"]), 0)

	def test_continue_learning_points_at_the_last_attempted_lesson_and_task(self):
		attempt(self.s1, "cx-l1", "task1", passed=0)
		item = self.home()["continue_learning"]
		self.assertEqual(item["reason"], "continue")
		self.assertEqual((item["lesson_id"], item["task_id"], item["task_number"]), ("cx-l1", "task1", 1))
		self.assertEqual((item["course_slug"], item["accent_color"]), ("cx-main", "blue"))
		self.assertEqual((item["task_count"], item["completed_tasks"]), (2, 0))

		attempt(self.s1, "cx-l2", "task2", passed=1)
		item = self.home()["continue_learning"]
		self.assertEqual((item["lesson_id"], item["task_id"], item["task_number"]), ("cx-l2", "task2", 2))

	def test_when_the_lesson_is_finished_it_points_at_the_next_one(self):
		complete(self.s1, "cx-l1")
		item = self.home()["continue_learning"]
		self.assertEqual((item["reason"], item["lesson_id"], item["task_id"]), ("next_lesson", "cx-l2", None))

	def test_nothing_to_continue_when_the_course_is_finished(self):
		complete(self.s1, "cx-l1")
		complete(self.s1, "cx-l2")
		self.assertIsNone(self.home()["continue_learning"])

	def test_course_progress_lists_only_started_courses(self):
		attempt(self.s1, "cx-l3", "task1")
		progress = self.home()["course_progress"]
		self.assertEqual([c["slug"] for c in progress], ["cx-other"])
		self.assertEqual((progress[0]["completed_tasks"], progress[0]["task_count"], progress[0]["percent"]), (1, 2, 50))
		self.assertEqual(progress[0]["next_lesson_id"], "cx-l3")

	def test_recent_results_are_newest_first_and_limited_to_ten(self):
		for i in range(12):
			attempt(self.s1, "cx-l1", "task1" if i % 2 else "task2", passed=i % 3, total=2)
		results = self.home()["recent_results"]
		self.assertEqual(len(results), 10)
		first = results[0]
		self.assertEqual(
			set(first),
			{"lesson_id", "lesson_title", "course_slug", "course_title", "task_id", "task_number", "passed", "score", "time_spent_seconds", "attempted_on"},
		)
		self.assertEqual(first["lesson_title"], "Lesson cx-l1")
		self.assertEqual(sorted(r["attempted_on"] for r in results), [r["attempted_on"] for r in reversed(results)])

	def test_recent_result_scores(self):
		attempt(self.s1, "cx-l1", "task1", passed=1, total=2)
		attempt(self.s1, "cx-l1", "task1", passed=2, total=2)
		newest, older = self.home()["recent_results"][:2]
		self.assertEqual((newest["passed"], newest["score"]), (True, 100))
		self.assertEqual((older["passed"], older["score"]), (False, 50))

	def test_results_of_unpublished_lessons_are_not_listed(self):
		attempt(self.s1, "cx-l1", "task1")
		frappe.db.set_value("Lab Lesson", "cx-l1", "is_published", 0)
		self.assertEqual(self.home()["recent_results"], [])
		self.assertIsNone(self.home()["continue_learning"])

	def test_weekly_activity_counts_attempts_per_day(self):
		for _ in range(3):
			attempt(self.s1, "cx-l1", "task1", passed=0)
		week = self.home()["weekly_activity"]
		self.assertEqual(week[-1]["attempts"], 3)
		self.assertEqual(week[-1]["date"], str(frappe.utils.getdate(frappe.utils.nowdate())))
		self.assertEqual(sum(d["attempts"] for d in week), 3)

	def test_streak_counts_consecutive_days(self):
		a1 = attempt(self.s1, "cx-l1", "task1")["attempt"]
		a2 = attempt(self.s1, "cx-l1", "task2")["attempt"]
		a3 = attempt(self.s1, "cx-l2", "task1")["attempt"]
		self.assertEqual(self.home()["streak_days"], 1)  # all today
		# Attempts are immutable through the API, so move them in the database for this test.
		frappe.db.set_value("Lab Task Attempt", a2, "attempted_on", add_to_date(now_datetime(), days=-1))
		frappe.db.set_value("Lab Task Attempt", a3, "attempted_on", add_to_date(now_datetime(), days=-2))
		self.assertEqual(self.home()["streak_days"], 3)
		frappe.db.set_value("Lab Task Attempt", a3, "attempted_on", add_to_date(now_datetime(), days=-4))
		self.assertEqual(self.home()["streak_days"], 2)
		week = self.home()["weekly_activity"]
		self.assertEqual(sum(d["attempts"] for d in week), 3)
		self.assertTrue(a1)

	def test_total_completed_tasks(self):
		complete(self.s1, "cx-l1")
		attempt(self.s1, "cx-l3", "task1")
		attempt(self.s1, "cx-l3", "task2", passed=0)
		self.assertEqual(self.home()["total_completed_tasks"], 3)

	def test_upcoming_tests_is_an_empty_list_for_now(self):
		self.assertEqual(self.home()["upcoming_tests"], [])

	def test_a_student_never_sees_another_students_data(self):
		complete(self.s2, "cx-l1")
		attempt(self.s2, "cx-l3", "task1", passed=0)
		home = self.home(self.s1)
		self.assertEqual((home["total_completed_tasks"], home["recent_results"], home["course_progress"]), (0, [], []))
		self.assertIsNone(home["continue_learning"])
		self.assertNotIn(self.s2, json.dumps(home))
		self.assertNoSolutions(home)
		# and the other way round, with real data on both sides
		complete(self.s1, "cx-l2")
		self.assertEqual(self.home(self.s2)["total_completed_tasks"], 2 + 0)
		self.assertNotIn(self.s1, json.dumps(self.home(self.s2)))


class TeacherCase(CoursesTestCase):
	def setUp(self):
		super().setUp()
		self.class1 = make_class("Class 1", self.t1, [self.s1, self.s2])
		self.class2 = make_class("Class 2", self.t2, [self.s3])

	def classes(self, user):
		with as_user(user):
			return api.get_my_classes()


class TestGetMyClasses(TeacherCase):
	def test_a_teacher_sees_only_their_own_classes(self):
		self.assertEqual([c["name"] for c in self.classes(self.t1)], [self.class1])
		self.assertEqual([c["name"] for c in self.classes(self.t2)], [self.class2])

	def test_an_admin_sees_every_class(self):
		names = {c["name"] for c in self.classes(self.admin)}
		self.assertTrue({self.class1, self.class2} <= names)

	def test_shape_and_student_counts(self):
		cls = self.classes(self.t1)[0]
		self.assertEqual(
			set(cls),
			{"name", "title", "grade", "academic_year", "teacher", "student_count", "completion_percent", "courses"},
		)
		self.assertEqual((cls["title"], cls["student_count"], cls["teacher"]), ("Class 1", 2, self.t1))

	def test_completion_is_class_wide_per_course(self):
		complete(self.s1, "cx-l1")  # 2 tasks of the 4 in cx-main, by 1 of 2 students
		cls = self.classes(self.t1)[0]
		main = by_slug(cls["courses"], "cx-main")
		self.assertEqual((main["task_count"], main["completed_tasks"], main["completion_percent"]), (4, 2, 25))
		other = by_slug(cls["courses"], "cx-other")
		self.assertEqual((other["completed_tasks"], other["completion_percent"]), (0, 0))
		self.assertGreater(cls["completion_percent"], 0)

		complete(self.s2, "cx-l1")
		complete(self.s2, "cx-l2")
		complete(self.s1, "cx-l2")
		main = by_slug(self.classes(self.t1)[0]["courses"], "cx-main")
		self.assertEqual(main["completion_percent"], 100)

	def test_other_classes_students_do_not_count(self):
		complete(self.s3, "cx-l1")  # s3 is in the other teacher's class
		main = by_slug(self.classes(self.t1)[0]["courses"], "cx-main")
		self.assertEqual(main["completed_tasks"], 0)
		main = by_slug(self.classes(self.t2)[0]["courses"], "cx-main")
		self.assertEqual((main["completed_tasks"], main["completion_percent"]), (2, 50))

	def test_a_student_listed_twice_counts_once(self):
		doc = frappe.get_doc("Lab Class", self.class1)
		doc.append("students", {"student": self.s1})
		doc.save(ignore_permissions=True)
		self.assertEqual(self.classes(self.t1)[0]["student_count"], 2)

	def test_unpublished_courses_and_lessons_are_not_measured(self):
		names = {c["slug"] for c in self.classes(self.t1)[0]["courses"]}
		self.assertTrue({"cx-main", "cx-other"} <= names)
		self.assertNotIn("cx-hidden", names)
		self.assertNotIn("cx-empty", names)

	def test_no_student_is_named_and_no_solutions(self):
		complete(self.s1, "cx-l1")
		payload = self.classes(self.t1)
		self.assertNoSolutions(payload)
		text = json.dumps(payload)
		for student in (self.s1, self.s2, self.s3):
			self.assertNotIn(student, text)

	def test_a_class_without_students(self):
		empty = make_class("Empty", self.t1, [])
		cls = next(c for c in self.classes(self.t1) if c["name"] == empty)
		self.assertEqual((cls["student_count"], cls["completion_percent"]), (0, 0))

	def test_a_teacher_without_classes_gets_an_empty_list(self):
		lonely = make_teacher("cx.lonely@codelab.test")
		self.assertEqual(self.classes(lonely), [])


class TestGetClassOverview(TeacherCase):
	def overview(self, user, name=None):
		with as_user(user):
			return api.get_class_overview(name or self.class1)

	def test_students_with_completion_and_last_active(self):
		complete(self.s1, "cx-l1")
		data = self.overview(self.t1)
		self.assertEqual(data["class"]["name"], self.class1)
		self.assertEqual(data["class"]["student_count"], 2)
		self.assertEqual(sorted(s["user"] for s in data["students"]), sorted([handle_for(self.s1), handle_for(self.s2)]))
		first = next(s for s in data["students"] if s["user"] == handle_for(self.s1))
		self.assertEqual(
			set(first),
			{"user", "full_name", "image", "completed_tasks", "task_count", "completion_percent", "courses", "last_active"},
		)
		self.assertEqual(first["courses"]["cx-main"], {"completed_tasks": 2, "percent": 50})
		self.assertEqual(first["courses"]["cx-other"], {"completed_tasks": 0, "percent": 0})
		self.assertTrue(first["last_active"])
		quiet = next(s for s in data["students"] if s["user"] == handle_for(self.s2))
		self.assertIsNone(quiet["last_active"])
		self.assertEqual(quiet["completion_percent"], 0)
		self.assertIn("cx-main", [c["slug"] for c in data["courses"]])

	def test_students_are_sorted_by_name(self):
		names = [s["full_name"].lower() for s in self.overview(self.t1)["students"]]
		self.assertEqual(names, sorted(names))

	def test_only_members_of_this_class_appear(self):
		complete(self.s3, "cx-l1")
		data = self.overview(self.t1)
		self.assertNotIn(self.s3, json.dumps(data))

	def test_a_teacher_cannot_open_someone_elses_class(self):
		with self.assertRaises(frappe.DoesNotExistError):
			self.overview(self.t1, self.class2)
		with self.assertRaises(frappe.DoesNotExistError):
			self.overview(self.t1, "CLASS-DOES-NOT-EXIST")

	def test_an_admin_can_open_any_class(self):
		self.assertEqual(self.overview(self.admin, self.class2)["class"]["name"], self.class2)

	def test_students_cannot_open_a_class(self):
		with self.assertRaises(frappe.PermissionError):
			self.overview(self.s1)

	def test_no_solutions_and_no_code(self):
		complete(self.s1, "cx-l1")
		payload = self.overview(self.t1)
		self.assertNoSolutions(payload)
		self.assertNotIn("print(", json.dumps(payload))  # submitted code is not part of the overview


class TestStudentAttempts(TeacherCase):
	def attempts(self, user, student=None, class_name=None):
		with as_user(user):
			return api.get_student_attempts(class_name or self.class1, student or self.s1)

	def test_lists_a_students_recent_attempts_newest_first(self):
		attempt(self.s1, "cx-l1", "task1", passed=1)
		attempt(self.s1, "cx-l1", "task1", passed=2)
		rows = self.attempts(self.t1)
		self.assertEqual(len(rows), 2)
		self.assertEqual(
			set(rows[0]),
			{"attempt", "lesson_id", "lesson_title", "task_id", "task_number", "passed", "tests_passed", "tests_total", "time_spent_seconds", "attempted_on"},
		)
		self.assertEqual((rows[0]["passed"], rows[1]["passed"]), (True, False))
		self.assertEqual((rows[0]["lesson_title"], rows[0]["task_number"]), ("Lesson cx-l1", 1))

	def test_limited_to_twenty(self):
		for _i in range(22):
			attempt(self.s1, "cx-l1", "task1", passed=0)
		self.assertEqual(len(self.attempts(self.t1)), 20)

	def test_only_students_of_the_teachers_own_class(self):
		attempt(self.s3, "cx-l1", "task1")
		with self.assertRaises(frappe.DoesNotExistError):
			self.attempts(self.t1, self.s3)  # s3 is in the other class
		with self.assertRaises(frappe.DoesNotExistError):
			self.attempts(self.t1, self.s1, self.class2)  # not their class
		with self.assertRaises(frappe.DoesNotExistError):
			self.attempts(self.t2, self.s1, self.class1)
		self.assertEqual(len(self.attempts(self.t2, self.s3, self.class2)), 1)
		self.assertEqual(len(self.attempts(self.admin, self.s3, self.class2)), 1)

	def test_students_cannot_call_it(self):
		with self.assertRaises(frappe.PermissionError):
			self.attempts(self.s1)

	def test_no_solutions(self):
		attempt(self.s1, "cx-l1", "task1")
		self.assertNoSolutions(self.attempts(self.t1))


class TestAttemptCode(TeacherCase):
	def code(self, user, attempt_name):
		with as_user(user):
			return api.get_attempt_code(attempt_name)

	def test_a_teacher_reads_the_code_of_their_students(self):
		name = attempt(self.s1, "cx-l1", "task1")["attempt"]
		data = self.code(self.t1, name)
		self.assertEqual(
			set(data),
			{"attempt", "student", "lesson_id", "lesson_title", "task_id", "runtime", "code", "passed", "attempted_on"},
		)
		self.assertEqual((data["code"], data["student"], data["runtime"], data["passed"]), ("print('hello')", handle_for(self.s1), "python", True))

	def test_other_teachers_and_students_cannot(self):
		name = attempt(self.s1, "cx-l1", "task1")["attempt"]
		with self.assertRaises(frappe.DoesNotExistError):
			self.code(self.t2, name)
		with self.assertRaises(frappe.PermissionError):
			self.code(self.s1, name)
		with self.assertRaises(frappe.PermissionError):
			self.code(self.s2, name)
		self.assertEqual(self.code(self.admin, name)["attempt"], name)

	def test_unknown_attempt(self):
		with self.assertRaises(frappe.DoesNotExistError):
			self.code(self.t1, "no-such-attempt")

	def test_it_is_the_students_code_not_the_solution(self):
		name = attempt(self.s1, "cx-l1", "task1")["attempt"]
		self.assertNoSolutions(self.code(self.t1, name))
