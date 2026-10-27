"""The two web courses import cleanly and idempotently, and their final tests can be created and linked (needs a bench site).

NOT RUN in the sandbox this was written in (no Frappe there): run it with
`bench --site <site> run-tests --app codelab --module codelab.tests.test_web_courses`.
"""

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import final_tests
from codelab.importer import import_lessons
from codelab.tests.utils import make_class, make_teacher, prepare

COURSES = {"web-intermediate": 10, "web-advanced": 9}


class TestWebCourses(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()

	def setUp(self):
		frappe.db.savepoint("web_courses")
		self.addCleanup(frappe.db.rollback, save_point="web_courses")

	def test_import_creates_both_courses_and_a_second_import_changes_nothing(self):
		import_lessons()
		for slug, lessons in COURSES.items():
			self.assertTrue(frappe.db.exists("Lab Course", slug))
			self.assertEqual(frappe.db.count("Lab Lesson", {"course": slug}), lessons)
		again = import_lessons()
		self.assertEqual(again["created"], [])
		self.assertEqual(again["updated"], [])
		self.assertEqual(again["removed"], [])

	def test_final_tests_are_created_once_linked_and_kept(self):
		import_lessons()
		teacher = make_teacher("web.teacher@example.org")
		cls = make_class("Web class", teacher.name if hasattr(teacher, "name") else teacher)
		first = final_tests.create_final_tests(teacher.name if hasattr(teacher, "name") else teacher, [cls], enable_certificates=True)
		self.assertEqual(len(first["created"]), 2)
		self.assertEqual(sorted(first["linked"]), sorted(COURSES))
		for slug in COURSES:
			test = frappe.db.get_value("Lab Course", slug, "final_test")
			self.assertTrue(test)
			self.assertEqual(frappe.db.get_value("Lab Test", test, "total_marks"), 28)
			self.assertEqual(frappe.db.get_value("Lab Course", slug, "certificate_enabled"), 1)
		second = final_tests.create_final_tests(teacher.name if hasattr(teacher, "name") else teacher, [cls])
		self.assertEqual(second["created"], [])
		self.assertEqual(len(second["existing"]), 2)
		self.assertEqual(second["linked"], [])
