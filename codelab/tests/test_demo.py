import io
from contextlib import redirect_stdout

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils.password import check_password

from codelab import demo
from codelab.install import STUDENT_ROLE, TEACHER_ROLE
from codelab.tests.utils import prepare


def run_seed(**kwargs):
	out = io.StringIO()
	with redirect_stdout(out):
		result = demo.seed(**kwargs)
	return result, out.getvalue()


class TestDemoSeed(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()

	def setUp(self):
		frappe.db.savepoint("demo_test")
		self.addCleanup(frappe.db.rollback, save_point="demo_test")
		for email in [demo.TEACHER_EMAIL, *demo.STUDENT_EMAILS]:
			if frappe.db.exists("User", email):
				frappe.delete_doc("User", email, force=1, ignore_permissions=True)
		for name in frappe.get_all("Lab Class", filters={"title": demo.CLASS_TITLE}, pluck="name"):
			frappe.delete_doc("Lab Class", name, force=1, ignore_permissions=True)

	def test_creates_teacher_students_class_and_lessons(self):
		result, out = run_seed()
		self.assertIn(demo.TEACHER_EMAIL, result["created"])
		self.assertIn(TEACHER_ROLE, frappe.get_roles(demo.TEACHER_EMAIL))
		for email in demo.STUDENT_EMAILS:
			self.assertIn(STUDENT_ROLE, frappe.get_roles(email))
			self.assertTrue(email.endswith("@codelab.test"))
		cls = frappe.get_doc("Lab Class", result["class"])
		self.assertEqual(cls.teacher, demo.TEACHER_EMAIL)
		self.assertEqual(sorted(r.student for r in cls.students), sorted(demo.STUDENT_EMAILS))
		self.assertEqual(frappe.db.count("Lab Lesson", {"imported": 1, "is_published": 1}) >= 14, True)

	def test_demo_users_are_website_users_without_desk_access(self):
		run_seed()
		for email in [demo.TEACHER_EMAIL, *demo.STUDENT_EMAILS]:
			self.assertEqual(frappe.db.get_value("User", email, "user_type"), "Website User")

	def test_passwords_are_random_printed_once_and_work(self):
		result, out = run_seed()
		printed = {}
		for line in out.splitlines():
			parts = line.split()
			if len(parts) == 2 and parts[0].endswith("@codelab.test"):
				printed[parts[0]] = parts[1]
		self.assertEqual(set(printed), {demo.TEACHER_EMAIL, *demo.STUDENT_EMAILS})
		self.assertEqual(len(set(printed.values())), 6)  # all different
		for email, password in printed.items():
			self.assertEqual(check_password(email, password), email)
			self.assertGreaterEqual(len(password), 12)

		_, again = run_seed()
		self.assertNotIn("@codelab.test ", again)  # no passwords the second time
		self.assertIn("already exist", again)
		for email, password in printed.items():
			self.assertEqual(check_password(email, password), email)  # unchanged

	def test_running_twice_creates_nothing_new(self):
		first, _ = run_seed()
		users = frappe.db.count("User")
		classes = frappe.db.count("Lab Class")
		lessons = frappe.db.count("Lab Lesson")
		second, _ = run_seed()
		self.assertEqual(second["created"], [])
		self.assertEqual(second["class"], first["class"])
		self.assertEqual((frappe.db.count("User"), frappe.db.count("Lab Class"), frappe.db.count("Lab Lesson")), (users, classes, lessons))
		self.assertEqual(second["lessons"]["created"], 0)

	def test_reset_passwords_replaces_them(self):
		_, out = run_seed()
		old = next(line.split()[1] for line in out.splitlines() if line.split()[:1] == [demo.STUDENT_EMAILS[0]])
		_, out2 = run_seed(reset_passwords=True)
		new = next(line.split()[1] for line in out2.splitlines() if line.split()[:1] == [demo.STUDENT_EMAILS[0]])
		self.assertNotEqual(old, new)
		self.assertEqual(check_password(demo.STUDENT_EMAILS[0], new), demo.STUDENT_EMAILS[0])

	def test_the_certificate_demo_makes_a_course_with_a_final_test_and_a_finished_student_gets_a_draft(self):
		from codelab.tests.utils import complete_course, set_signing_key, take_final_test

		seeded, _ = run_seed()
		result = demo.seed_certificates()
		self.assertEqual(result["class"], seeded["class"])
		course = frappe.get_doc("Lab Course", demo.CERT_COURSE)
		self.assertEqual((course.certificate_enabled, course.final_test, course.certificate_pass_percentage), (1, result["test"], 50))
		test = frappe.get_doc("Lab Test", result["test"])
		self.assertEqual(len(test.items), 4)
		self.assertEqual(test.total_marks, 4)
		self.assertEqual(frappe.db.get_value("Lab Class", result["class"], "issuing_organisation"), result["organisation"])
		self.assertEqual(frappe.db.get_value("Lab Organisation", result["organisation"], "title"), "TechEthica Islamic Tech Academy")

		again = demo.seed_certificates()  # safe to repeat: nothing is made twice
		self.assertEqual(again, result)
		self.assertEqual(frappe.db.count("Lab Test", {"title": "Certificate Demo final test"}), 1)

		set_signing_key()
		student = demo.STUDENT_EMAILS[0]
		complete_course(student, [demo.CERT_LESSON])
		take_final_test(student, test, 4)
		self.assertEqual(frappe.db.get_value("Lab Certificate", {"student": student, "course": demo.CERT_COURSE}, "status"), "Draft")

	def test_a_missing_student_is_added_back_to_the_class(self):
		result, _ = run_seed()
		cls = frappe.get_doc("Lab Class", result["class"])
		cls.students = cls.students[:2]
		cls.save(ignore_permissions=True)
		run_seed()
		self.assertEqual(frappe.db.count("Lab Class Student", {"parent": result["class"]}), 5)
