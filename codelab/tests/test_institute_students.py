"""The institute-wide students view: an institute admin sees every active student of their institute, in a class or not, and nobody else's."""

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab import institutes as inst
from codelab.tests.test_permissions import make_attempt, make_progress
from codelab.tests.utils import (
	as_user,
	make_class,
	make_course,
	make_institute,
	make_lesson,
	make_person,
	prepare,
)


def call(user, fn, *args, **kwargs):
	with as_user(user):
		return fn(*args, **kwargs)


class TestInstituteStudents(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.A = make_institute("IS-A", "Students School A")
		cls.B = make_institute("IS-B", "Students School B")
		cls.course = make_course("is-course", "IS Course")
		cls.lesson = make_lesson("is-lesson", course=cls.course)
		cls.admin = make_person("is.admin@codelab.test", cls.A, inst.INSTITUTE_ADMIN)
		cls.teacher = make_person("is.teacher@codelab.test", cls.A, inst.TEACHER)
		cls.in_class = make_person("is.inclass@codelab.test", cls.A, inst.STUDENT)
		cls.loose = make_person("is.loose@codelab.test", cls.A, inst.STUDENT)
		cls.practice = make_person("is.practice@codelab.test", cls.A, inst.STUDENT, is_practice=1)
		cls.ended = make_person("is.ended@codelab.test", cls.A, inst.STUDENT)
		inst.end_membership(frappe.db.get_value("Lab Institute Membership", {"user": cls.ended, "institute": cls.A}))
		cls.elsewhere = make_person("is.elsewhere@codelab.test", cls.B, inst.STUDENT)
		cls.klass = make_class("IS Class", cls.teacher, [cls.in_class], institute=cls.A)
		make_progress(cls.loose, cls.lesson, "task1")
		frappe.db.set_value("Lab Task Progress", {"student": cls.loose, "lesson": cls.lesson}, "status", "Completed")
		cls.attempt = make_attempt(cls.loose, cls.lesson, "task1", passed=1)
		frappe.db.set_value("Lab Task Attempt", cls.attempt.name, "institute", cls.A)

	def rows(self):
		out = call(self.admin, api.list_institute_students)
		return out, {r["user"]: r for r in out["students"]}

	def handle(self, user):
		return inst.handle_for(user)

	def test_every_active_student_shows_class_or_not_and_other_schools_and_ended_do_not(self):
		_out, rows = self.rows()
		for user in (self.in_class, self.loose, self.practice):
			self.assertIn(self.handle(user), rows)
		self.assertNotIn(self.handle(self.ended), rows)
		self.assertNotIn(self.handle(self.elsewhere), rows)

	def test_classes_practice_and_progress_are_reported(self):
		_out, rows = self.rows()
		self.assertEqual(rows[self.handle(self.in_class)]["classes"], ["IS Class"])
		self.assertEqual(rows[self.handle(self.loose)]["classes"], [])
		self.assertTrue(rows[self.handle(self.practice)]["is_practice"])
		self.assertEqual(rows[self.handle(self.loose)]["completed_tasks"], 1)
		self.assertEqual(rows[self.handle(self.in_class)]["completed_tasks"], 0)

	def test_search_by_name_or_username(self):
		out = call(self.admin, api.list_institute_students, "loose")
		self.assertEqual([r["user"] for r in out["students"]], [self.handle(self.loose)])

	def test_attempts_and_code_are_open_to_the_institute_admin_for_a_student_in_no_class(self):
		attempts = call(self.admin, api.get_institute_student_attempts, self.handle(self.loose))
		self.assertEqual(len(attempts), 1)
		code = call(self.admin, api.get_attempt_code, attempts[0]["attempt"])
		self.assertEqual(code["code"], "print('hello')")

	def test_a_student_of_another_school_is_not_found(self):
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin, api.get_institute_student_attempts, self.handle(self.elsewhere))

	def test_a_teacher_still_cannot_see_a_student_in_no_class(self):
		with self.assertRaises(frappe.PermissionError):
			call(self.teacher, api.list_institute_students)
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.teacher, api.get_attempt_code, self.attempt.name)
		self.assertNotIn(self.loose, inst.student_ids_in_scope(self.teacher))
		self.assertIn(self.loose, inst.student_ids_in_scope(self.admin))

	def test_a_student_in_no_class_has_a_heatmap_and_cell_detail(self):
		data = call(self.admin, api.get_institute_student_heatmap, self.handle(self.loose), self.course)
		self.assertEqual(data["course"], self.course)
		self.assertEqual(len(data["students"]), 1)
		states = [cell[0] for cell in data["students"][0]["cells"]]
		self.assertEqual(len(states), len(data["tasks"]))
		self.assertIn(states[0], ("passed_first", "passed_later"))  # task1 was completed
		self.assertEqual(states[1], "not_started")
		cell = call(self.admin, api.get_institute_student_cell, self.handle(self.loose), self.lesson, "task1")
		self.assertEqual(cell["status"], "Completed")
		self.assertEqual(cell["latest_code"], "print('hello')")

	def test_the_heatmap_is_refused_for_other_schools_and_for_teachers(self):
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin, api.get_institute_student_heatmap, self.handle(self.elsewhere))
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin, api.get_institute_student_cell, self.handle(self.elsewhere), self.lesson, "task1")
		with self.assertRaises(frappe.PermissionError):
			call(self.teacher, api.get_institute_student_heatmap, self.handle(self.loose))

	def test_a_student_with_some_courses_gets_only_those_in_the_picker(self):
		other = make_course("is-other", "IS Other")
		make_lesson("is-other-lesson", course=other)
		membership = frappe.db.get_value("Lab Institute Membership", {"user": self.loose, "institute": self.A, "role_in_institute": inst.STUDENT})
		import json

		call(self.admin, api.set_membership_courses, json.dumps([membership]), json.dumps([self.course]))
		data = call(self.admin, api.get_institute_student_heatmap, self.handle(self.loose))
		self.assertEqual([c["slug"] for c in data["courses"]], [self.course])
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin, api.get_institute_student_heatmap, self.handle(self.loose), other)
