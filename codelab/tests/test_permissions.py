import frappe
from frappe.permissions import add_permission
from frappe.tests.utils import FrappeTestCase

from codelab.install import STUDENT_ROLE
from codelab.permissions import student_data_query_conditions
from codelab.tests.utils import (
	as_user,
	make_class,
	make_lesson,
	make_student,
	make_teacher,
	make_user,
	prepare,
)


def make_attempt(student, lesson, task_id="task1", passed=0):
	return frappe.get_doc(
		{
			"doctype": "Lab Task Attempt",
			"student": student,
			"lesson": lesson,
			"task_id": task_id,
			"code": "print('hello')",
			"tests_passed": 2 if passed else 1,
			"tests_total": 2,
		}
	).insert(ignore_permissions=True)


def make_progress(student, lesson, task_id="task1"):
	return frappe.get_doc(
		{"doctype": "Lab Task Progress", "student": student, "lesson": lesson, "task_id": task_id, "status": "In progress", "attempts": 1}
	).insert(ignore_permissions=True)


class TestPermissions(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.lesson = make_lesson("perm-lesson")
		cls.s1 = make_student("perm.s1@codelab.test")
		cls.s2 = make_student("perm.s2@codelab.test")
		cls.s3 = make_student("perm.s3@codelab.test")
		cls.t1 = make_teacher("perm.t1@codelab.test")
		cls.t2 = make_teacher("perm.t2@codelab.test")
		cls.nobody = make_user("perm.nobody@codelab.test", roles=[])
		cls.class1 = make_class("Class of t1", cls.t1, [cls.s1, cls.s2])
		cls.class2 = make_class("Class of t2", cls.t2, [cls.s3])
		cls.a1 = make_attempt(cls.s1, cls.lesson)
		cls.a2 = make_attempt(cls.s2, cls.lesson)
		cls.a3 = make_attempt(cls.s3, cls.lesson)
		cls.p1 = make_progress(cls.s1, cls.lesson)
		cls.p3 = make_progress(cls.s3, cls.lesson)

	def names(self, doctype, user):
		with as_user(user):
			return {r.name for r in frappe.get_list(doctype, fields=["name"], limit_page_length=0)}

	# ---- students -----------------------------------------------------------
	def test_student_lists_only_own_attempts_and_progress(self):
		self.assertEqual(self.names("Lab Task Attempt", self.s1), {self.a1.name})
		self.assertEqual(self.names("Lab Task Progress", self.s1), {self.p1.name})

	def test_student_cannot_open_someone_elses_row(self):
		with as_user(self.s1):
			self.assertTrue(frappe.has_permission("Lab Task Attempt", "read", self.a1.name))
			self.assertFalse(frappe.has_permission("Lab Task Attempt", "read", self.a2.name))
			self.assertFalse(frappe.has_permission("Lab Task Progress", "read", self.p3.name))
			self.assertRaises(frappe.PermissionError, frappe.get_doc("Lab Task Attempt", self.a3.name).check_permission, "read")

	def test_student_cannot_create_or_edit_directly(self):
		with as_user(self.s1):
			for doctype in ("Lab Task Attempt", "Lab Task Progress"):
				self.assertFalse(frappe.has_permission(doctype, "create"))
				self.assertFalse(frappe.has_permission(doctype, "write"))
				self.assertFalse(frappe.has_permission(doctype, "delete"))
			doc = frappe.get_doc(
				{"doctype": "Lab Task Attempt", "student": self.s1, "lesson": self.lesson, "task_id": "task1", "code": "x", "tests_passed": 2, "tests_total": 2}
			)
			self.assertRaises(frappe.PermissionError, doc.insert)
			progress = frappe.get_doc("Lab Task Progress", self.p1.name)
			progress.status = "Completed"
			self.assertRaises(frappe.PermissionError, progress.save)

	def test_student_cannot_read_classes(self):
		with as_user(self.s1):
			self.assertFalse(frappe.has_permission("Lab Class", "read"))
			self.assertRaises(frappe.PermissionError, frappe.get_list, "Lab Class")

	def test_user_without_codelab_role_sees_nothing(self):
		with as_user(self.nobody):
			for doctype in ("Lab Task Attempt", "Lab Task Progress", "Lab Class", "Lab Lesson"):
				self.assertFalse(frappe.has_permission(doctype, "read"), doctype)
		self.assertEqual(student_data_query_conditions(self.nobody, "Lab Task Attempt"), "1=0")

	# ---- teachers -----------------------------------------------------------
	def test_teacher_sees_only_students_of_their_own_classes(self):
		self.assertEqual(self.names("Lab Task Attempt", self.t1), {self.a1.name, self.a2.name})
		self.assertEqual(self.names("Lab Task Progress", self.t1), {self.p1.name})
		self.assertEqual(self.names("Lab Task Attempt", self.t2), {self.a3.name})
		with as_user(self.t1):
			self.assertFalse(frappe.has_permission("Lab Task Attempt", "read", self.a3.name))
			self.assertFalse(frappe.has_permission("Lab Task Progress", "read", self.p3.name))

	def test_teacher_cannot_write_attempts_or_progress(self):
		with as_user(self.t1):
			self.assertFalse(frappe.has_permission("Lab Task Attempt", "write", self.a1.name))
			self.assertFalse(frappe.has_permission("Lab Task Progress", "write", self.p1.name))
			self.assertFalse(frappe.has_permission("Lab Task Attempt", "create"))

	def test_teacher_sees_only_own_classes(self):
		self.assertEqual(self.names("Lab Class", self.t1), {self.class1})
		self.assertEqual(self.names("Lab Class", self.t2), {self.class2})
		with as_user(self.t1):
			self.assertTrue(frappe.has_permission("Lab Class", "read", self.class1))
			self.assertFalse(frappe.has_permission("Lab Class", "read", self.class2))
			self.assertFalse(frappe.has_permission("Lab Class", "write", self.class1))

	def test_teacher_loses_access_when_student_leaves_class(self):
		frappe.db.savepoint("leave_class")
		self.addCleanup(frappe.db.rollback, save_point="leave_class")
		cls = frappe.get_doc("Lab Class", self.class1)
		cls.students = [r for r in cls.students if r.student != self.s2]
		cls.save(ignore_permissions=True)
		self.assertEqual(self.names("Lab Task Attempt", self.t1), {self.a1.name})

	# ---- admin --------------------------------------------------------------
	def test_admin_sees_everything(self):
		admin_names = self.names("Lab Task Attempt", "Administrator")
		self.assertTrue({self.a1.name, self.a2.name, self.a3.name} <= admin_names)
		sysmgr = make_user("perm.admin@codelab.test", roles=["System Manager"])
		self.assertTrue({self.a1.name, self.a3.name} <= self.names("Lab Task Attempt", sysmgr))
		with as_user(sysmgr):
			self.assertTrue(frappe.has_permission("Lab Task Progress", "write", self.p1.name))

	# ---- immutability -------------------------------------------------------
	def test_attempt_cannot_be_changed_even_by_admin(self):
		attempt = frappe.get_doc("Lab Task Attempt", self.a1.name)
		attempt.code = "print('edited')"
		self.assertRaises(frappe.PermissionError, attempt.save, ignore_permissions=True)
		sysmgr = make_user("perm.admin2@codelab.test", roles=["System Manager"])
		with as_user(sysmgr):
			self.assertTrue(frappe.has_permission("Lab Task Attempt", "read"))
			self.assertFalse(frappe.has_permission("Lab Task Attempt", "write"))

	def test_passed_is_computed_not_trusted(self):
		frappe.db.savepoint("forged")
		self.addCleanup(frappe.db.rollback, save_point="forged")
		forged = frappe.get_doc(
			{"doctype": "Lab Task Attempt", "student": self.s1, "lesson": self.lesson, "task_id": "task2", "code": "x", "tests_passed": 1, "tests_total": 2, "passed": 1}
		).insert(ignore_permissions=True)
		self.assertEqual(forged.passed, 0)

	# ---- solutions never reach students --------------------------------------
	def test_students_have_no_direct_access_to_lessons(self):
		with as_user(self.s1):
			for doctype in ("Lab Lesson", "Lab Track"):
				self.assertFalse(frappe.has_permission(doctype, "read"))
			self.assertRaises(frappe.PermissionError, frappe.get_list, "Lab Lesson", fields=["name"])
			self.assertRaises(frappe.PermissionError, frappe.get_doc("Lab Lesson", self.lesson).check_permission, "read")
			self.assertRaises(frappe.PermissionError, frappe.get_list, "Lab Task", fields=["solution"], parent_doctype="Lab Lesson")

	def test_solution_is_hidden_from_students_even_if_lesson_read_is_granted(self):
		"""Defence in depth: if an admin ever lets students read lessons, `solution` (permlevel 1) stays hidden."""
		add_permission("Lab Lesson", STUDENT_ROLE, 0)
		try:
			frappe.clear_cache(doctype="Lab Lesson")
			with as_user(self.s1):
				doc = frappe.get_doc("Lab Lesson", self.lesson)
				doc.apply_fieldlevel_read_permissions()
				self.assertEqual(len(doc.tasks), 2)
				for task in doc.tasks:
					self.assertFalse(task.get("solution"))
					self.assertTrue(task.tests)
				rows = frappe.get_list("Lab Task", fields=["task_id", "solution"], parent_doctype="Lab Lesson", filters={"parent": self.lesson})
				self.assertTrue(rows)
				for row in rows:
					self.assertFalse(row.get("solution"))
		finally:
			# add_permission copies the standard rules into Custom DocPerm; drop them all again.
			frappe.db.delete("Custom DocPerm", {"parent": "Lab Lesson"})
			frappe.clear_cache(doctype="Lab Lesson")

	def test_teacher_can_read_solutions(self):
		with as_user(self.t1):
			doc = frappe.get_doc("Lab Lesson", self.lesson)
			doc.apply_fieldlevel_read_permissions()
			self.assertEqual(doc.tasks[0].solution, "SOLUTION-task1")

	def test_teacher_cannot_edit_lessons(self):
		with as_user(self.t1):
			self.assertFalse(frappe.has_permission("Lab Lesson", "write"))
			self.assertFalse(frappe.has_permission("Lab Lesson", "create"))

	# ---- data minimisation --------------------------------------------------
	def test_no_contact_or_birth_fields_were_added(self):
		banned = ("phone", "mobile", "address", "birth", "dob", "email")
		for doctype in ("Lab Class", "Lab Class Student", "Lab Task Attempt", "Lab Task Progress"):
			for df in frappe.get_meta(doctype).fields:
				self.assertFalse(any(b in df.fieldname for b in banned), f"{doctype}.{df.fieldname}")
