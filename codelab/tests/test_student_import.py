import csv
import os
import stat
import tempfile
from pathlib import Path

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils.password import check_password

from codelab.install import STUDENT_ROLE
from codelab.student_import import import_students
from codelab.tests.utils import make_class, make_student, make_teacher, prepare


def password_hash(email):
	rows = frappe.db.sql("select password from `__Auth` where doctype = 'User' and name = %s and fieldname = 'password'", email)
	return rows[0][0] if rows else None


GOOD = "email,first_name,last_name\nimp1@codelab.test,Asha,Verma\nimp2@codelab.test,Ravi,Kumar\n"


class TestStudentImport(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.teacher = make_teacher("sim.teacher@codelab.test")

	def setUp(self):
		frappe.db.savepoint("student_import_test")
		self.addCleanup(frappe.db.rollback, save_point="student_import_test")
		self.dir = tempfile.mkdtemp()
		self.passwords = str(Path(self.dir) / "passwords.csv")
		self.class_name = make_class("Import Class", self.teacher, [])

	def run_import(self, text=GOOD, **kw):
		kw.setdefault("class_name", self.class_name)
		kw.setdefault("passwords_file", self.passwords)
		return import_students(text, **kw)

	def members(self):
		return sorted(frappe.get_all("Lab Class Student", filters={"parent": self.class_name}, pluck="student"))

	def test_dry_run_reports_and_writes_nothing(self):
		users = frappe.db.count("User")
		result = self.run_import(dry_run=True)
		self.assertEqual(result["problems"], [])
		self.assertEqual(result["created"], ["imp1@codelab.test", "imp2@codelab.test"])
		self.assertEqual(result["added_to_class"], ["imp1@codelab.test", "imp2@codelab.test"])
		self.assertEqual(frappe.db.count("User"), users)
		self.assertEqual(self.members(), [])
		self.assertFalse(os.path.exists(self.passwords))

	def test_creates_website_users_with_the_student_role_and_adds_them_to_the_class(self):
		result = self.run_import()
		self.assertEqual(result["problems"], [])
		for email in ("imp1@codelab.test", "imp2@codelab.test"):
			self.assertEqual(frappe.db.get_value("User", email, ["user_type", "enabled"], as_dict=True), {"user_type": "Website User", "enabled": 1})
			self.assertIn(STUDENT_ROLE, frappe.get_roles(email))
		self.assertEqual(frappe.db.get_value("User", "imp1@codelab.test", ["first_name", "last_name"], as_dict=True), {"first_name": "Asha", "last_name": "Verma"})
		self.assertEqual(self.members(), ["imp1@codelab.test", "imp2@codelab.test"])

	def test_passwords_go_to_a_private_file_and_work(self):
		result = self.run_import()
		self.assertEqual(result["passwords_file"], self.passwords)
		self.assertEqual(stat.S_IMODE(os.stat(self.passwords).st_mode), 0o600)
		with open(self.passwords, newline="") as f:
			rows = list(csv.DictReader(f))
		self.assertEqual([r["email"] for r in rows], ["imp1@codelab.test", "imp2@codelab.test"])
		self.assertEqual(len({r["password"] for r in rows}), 2)
		for r in rows:
			self.assertGreaterEqual(len(r["password"]), 12)
			self.assertEqual(check_password(r["email"], r["password"]), r["email"])
		self.assertNotIn(rows[0]["password"], str(result))  # never part of what is printed

	def test_an_existing_password_file_is_never_overwritten(self):
		Path(self.passwords).write_text("keep me")
		with self.assertRaises(FileExistsError):
			self.run_import()
		self.assertEqual(Path(self.passwords).read_text(), "keep me")
		self.assertFalse(frappe.db.exists("User", "imp1@codelab.test"))

	def test_an_existing_student_is_reused_and_keeps_their_password(self):
		make_student("imp1@codelab.test")
		before = password_hash("imp1@codelab.test")
		result = self.run_import()
		self.assertEqual((result["created"], result["existing"]), (["imp2@codelab.test"], ["imp1@codelab.test"]))
		self.assertEqual(password_hash("imp1@codelab.test"), before)
		with open(self.passwords, newline="") as f:
			self.assertEqual([r["email"] for r in csv.DictReader(f)], ["imp2@codelab.test"])
		self.assertEqual(len(self.members()), 2)

	def test_running_it_twice_changes_nothing_the_second_time(self):
		self.run_import()
		second_file = str(Path(self.dir) / "second.csv")
		result = self.run_import(passwords_file=second_file)
		self.assertEqual((result["created"], result["added_to_class"]), ([], []))
		self.assertEqual(sorted(result["already_in_class"]), ["imp1@codelab.test", "imp2@codelab.test"])
		self.assertIsNone(result["passwords_file"])
		self.assertFalse(os.path.exists(second_file))
		self.assertEqual(len(self.members()), 2)

	def test_a_teacher_or_other_account_in_the_file_stops_everything(self):
		text = GOOD + f"{self.teacher},Tea,Cher\n"
		users = frappe.db.count("User")
		result = self.run_import(text)
		self.assertEqual(len(result["problems"]), 1)
		self.assertIn(self.teacher, result["problems"][0])
		self.assertIn("Line 4", result["problems"][0])
		self.assertEqual(frappe.db.count("User"), users)
		self.assertEqual(self.members(), [])
		self.assertFalse(os.path.exists(self.passwords))
		self.assertNotIn(STUDENT_ROLE, frappe.get_roles(self.teacher))

	def test_a_bad_file_stops_everything(self):
		users = frappe.db.count("User")
		result = self.run_import("email,first_name\nnot-an-email,Asha\nimp2@codelab.test,Ravi\n")
		self.assertEqual(len(result["problems"]), 1)
		self.assertEqual(frappe.db.count("User"), users)

	def test_a_class_is_required_and_only_one_way_of_naming_it(self):
		self.assertTrue(import_students(GOOD, passwords_file=self.passwords)["problems"])
		both = import_students(GOOD, class_name=self.class_name, create_class={"title": "X", "teacher": self.teacher}, passwords_file=self.passwords)
		self.assertTrue(both["problems"])

	def test_unknown_and_ambiguous_classes_are_explained(self):
		self.assertIn("There is no class", self.run_import(class_name="No such class")["problems"][0])
		make_class("Twin", self.teacher, [])
		make_class("Twin", self.teacher, [])
		self.assertIn("classes are called", self.run_import(class_name="Twin")["problems"][0])

	def test_a_class_can_be_found_by_its_title(self):
		self.assertEqual(self.run_import(class_name="Import Class")["class"], self.class_name)

	def test_create_class(self):
		result = self.run_import(class_name=None, create_class={"title": "Brand New", "teacher": self.teacher, "grade": 6})
		self.assertEqual(result["problems"], [])
		cls = frappe.get_doc("Lab Class", result["class"])
		self.assertEqual((cls.title, cls.grade, cls.teacher), ("Brand New", 6, self.teacher))
		self.assertEqual(sorted(r.student for r in cls.students), ["imp1@codelab.test", "imp2@codelab.test"])

	def test_create_class_needs_a_real_teacher(self):
		for teacher in (None, "nobody@codelab.test", make_student("sim.notteacher@codelab.test")):
			result = self.run_import(class_name=None, create_class={"title": "X", "teacher": teacher})
			self.assertTrue(result["problems"], teacher)

	def test_reset_emails_and_a_passwords_file_cannot_be_combined(self):
		result = self.run_import(send_reset_emails=True)
		self.assertTrue(any("not both" in p for p in result["problems"]))
