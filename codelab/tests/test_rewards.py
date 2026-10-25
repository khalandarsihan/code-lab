"""Stars, badges, levels and the class switches, on the server.

Needs a Frappe site like the other tests (bench --site <site> run-tests --app codelab --module codelab.tests.test_rewards).
The rules themselves (no database) are tested in test_rewards_rules.py.
"""

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api, rewards
from codelab.tests.utils import (
	as_user,
	make_class,
	make_course,
	make_lesson,
	make_student,
	make_teacher,
	prepare,
	reset_save_rate_limit,
)


class RewardsCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.teacher = make_teacher("rw.t@codelab.test")
		cls.other_teacher = make_teacher("rw.t2@codelab.test")
		cls.s1 = make_student("rw.s1@codelab.test")
		cls.s2 = make_student("rw.s2@codelab.test")
		cls.s3 = make_student("rw.s3@codelab.test")
		cls.klass = make_class("Rewards class", cls.teacher, [cls.s1, cls.s2])

	def setUp(self):
		reset_save_rate_limit()
		make_course("rw-course")
		make_lesson("rw-lesson", task_count=2, course="rw-course")

	def check(self, student, task, *, passed=True, hints=0):
		with as_user(student):
			return api.save_attempt("rw-lesson", task, "x", 2 if passed else 0, 2, hints_used=hints)

	def stars(self, student, task):
		return frappe.db.get_value("Lab Task Progress", {"student": student, "lesson": "rw-lesson", "task_id": task}, "stars")


class TestStars(RewardsCase):
	def test_first_try_without_help_is_three_stars(self):
		self.check(self.s1, "task1")
		self.assertEqual(self.stars(self.s1, "task1"), 3)

	def test_a_second_try_is_two_stars_and_a_hint_is_one(self):
		self.check(self.s1, "task1", passed=False)
		self.check(self.s1, "task1")
		self.assertEqual(self.stars(self.s1, "task1"), 2)
		self.check(self.s2, "task2", hints=1)
		self.assertEqual(self.stars(self.s2, "task2"), 1)

	def test_stars_only_go_up(self):
		self.check(self.s1, "task1")
		self.check(self.s1, "task1", passed=False)
		self.check(self.s1, "task1")
		self.assertEqual(self.stars(self.s1, "task1"), 3)

	def test_an_attempt_that_does_not_pass_earns_nothing(self):
		self.check(self.s3, "task1", passed=False)
		self.assertFalse(self.stars(self.s3, "task1"))

	def test_the_progress_the_page_reads_carries_the_stars(self):
		self.check(self.s1, "task1")
		with as_user(self.s1):
			self.assertEqual(api.get_my_progress()["rw-lesson"]["tasks"]["task1"]["stars"], 3)


class TestBadgesAndLevels(RewardsCase):
	def badges(self, student):
		return {(b["badge"], b["ref"]) for b in rewards.summary(student)["badges"]}

	def test_the_first_pass_earns_a_badge_once(self):
		self.check(self.s1, "task1")
		self.assertIn(("first-task", None), self.badges(self.s1))
		self.check(self.s1, "task1")
		rows = frappe.get_all("Lab Badge Award", filters={"student": self.s1, "badge": "first-task"})
		self.assertEqual(len(rows), 1)

	def test_finishing_a_lesson_and_its_course(self):
		self.check(self.s1, "task1")
		self.check(self.s1, "task2")
		have = self.badges(self.s1)
		self.assertIn(("first-lesson", None), have)
		self.assertIn(("course", "rw-course"), have)

	def test_points_and_level_follow_the_stars(self):
		self.check(self.s1, "task1")  # 3 stars: 10 + 15 points
		s = rewards.summary(self.s1)
		self.assertEqual((s["tasks"], s["stars"], s["points"], s["level"]["level"]), (1, 3, 25, 1))

	def test_a_student_with_no_progress_has_an_empty_display(self):
		s = rewards.summary(self.s3)
		self.assertEqual((s["enabled"], s["stars"], s["badges"]), (True, 0, []))

	def test_a_badge_cannot_be_awarded_twice_by_the_database(self):
		self.check(self.s1, "task1")
		with self.assertRaises(frappe.DuplicateEntryError):
			frappe.get_doc({"doctype": "Lab Badge Award", "student": self.s1, "badge": "first-task"}).insert(ignore_permissions=True)

	def test_get_rewards_is_only_your_own(self):
		self.check(self.s1, "task1")
		with as_user(self.s2):
			self.assertEqual(api.get_rewards()["stars"], 0)
		with as_user(self.s1):
			self.assertEqual(api.get_rewards()["stars"], 3)

	def test_a_student_cannot_read_anyone_elses_badges_through_the_doctype_layer(self):
		self.check(self.s1, "task1")
		with as_user(self.s2):
			self.assertEqual(frappe.get_list("Lab Badge Award", filters={"student": self.s1}), [])


class TestClassSwitches(RewardsCase):
	def tearDown(self):
		frappe.db.set_value("Lab Class", self.klass, {"rewards_enabled": 1, "sound_allowed": 1})

	def test_a_teacher_can_switch_rewards_and_sound_off_and_on(self):
		self.check(self.s1, "task1")
		with as_user(self.teacher):
			out = api.set_class_options(self.klass, rewards_enabled=0, sound_allowed=0)
		self.assertEqual(out, {"rewards_enabled": False, "sound_allowed": False})
		off = rewards.summary(self.s1)
		self.assertEqual(off, {"enabled": False, "sound_allowed": False})  # no numbers at all
		with as_user(self.teacher):
			api.set_class_options(self.klass, rewards_enabled=1)
		self.assertEqual(rewards.summary(self.s1)["stars"], 3)  # nothing was lost

	def test_the_strictest_class_wins(self):
		other = make_class("Strict class", self.other_teacher, [self.s1])
		frappe.db.set_value("Lab Class", other, "sound_allowed", 0)
		self.assertFalse(rewards.summary(self.s1)["sound_allowed"])
		self.assertTrue(rewards.summary(self.s3)["sound_allowed"])  # in no class: allowed

	def test_only_the_teacher_of_the_class_may_change_it(self):
		with as_user(self.other_teacher), self.assertRaises(frappe.DoesNotExistError):
			api.set_class_options(self.klass, rewards_enabled=0)
		with as_user(self.s1), self.assertRaises(frappe.PermissionError):
			api.set_class_options(self.klass, rewards_enabled=0)

	def test_get_my_classes_reports_the_switches(self):
		with as_user(self.teacher):
			row = next(c for c in api.get_my_classes() if c["name"] == self.klass)
		self.assertEqual((row["rewards_enabled"], row["sound_allowed"]), (True, True))
