"""Resetting a person's password from the People tab: a new one-time password, a forced change, and who may reset whom."""

import json

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils.password import check_password

from codelab import accounts, api
from codelab import institutes as inst
from codelab.tests.utils import as_user, make_institute, make_person, prepare


def call(user, fn, *args, **kwargs):
	with as_user(user):
		return fn(*args, **kwargs)


class TestPasswordReset(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.A = make_institute("PR-A", "Reset School A")
		cls.B = make_institute("PR-B", "Reset School B")
		cls.admin = make_person("pr.admin@codelab.test", cls.A, inst.INSTITUTE_ADMIN)
		cls.admin_b = make_person("pr.admin.b@codelab.test", cls.B, inst.INSTITUTE_ADMIN)
		cls.student = make_person("pr.student@codelab.test", cls.A, inst.STUDENT)
		cls.student2 = make_person("pr.student2@codelab.test", cls.A, inst.STUDENT)
		cls.teacher = make_person("pr.teacher@codelab.test", cls.A, inst.TEACHER)
		cls.shared = make_person("pr.shared@codelab.test", cls.A, inst.STUDENT)
		inst.add_membership(cls.shared, cls.B, inst.TEACHER)

	def membership(self, user, role=inst.STUDENT, institute=None):
		return frappe.db.get_value("Lab Institute Membership", {"user": user, "institute": institute or self.A, "role_in_institute": role})

	def reset(self, actor, *memberships):
		return call(actor, api.reset_member_passwords, json.dumps(list(memberships)))

	def test_a_reset_gives_a_working_one_time_password_and_forces_a_change(self):
		out = self.reset(self.admin, self.membership(self.student), self.membership(self.student2))
		self.assertEqual(len(out["reset"]), 2)
		first = out["reset"][0]
		self.assertEqual(set(first), {"username", "full_name", "role", "temporary_password"})
		self.assertEqual(len(first["temporary_password"]), len(accounts.temporary_password()))
		user = frappe.db.get_value("User", {"username": first["username"]}) or first["username"]
		check_password(user, first["temporary_password"])  # raises when it is wrong
		self.assertTrue(accounts.must_change_password(user))
		self.assertNotEqual(out["reset"][0]["temporary_password"], out["reset"][1]["temporary_password"])

	def test_the_password_is_never_written_to_the_audit_log(self):
		out = self.reset(self.admin, self.membership(self.student))
		password = out["reset"][0]["temporary_password"]
		for row in frappe.get_all("Lab Audit Log", fields=["*"]):
			self.assertNotIn(password, json.dumps(row, default=str))
		self.assertTrue(frappe.db.exists("Lab Audit Log", {"action": "password reset", "institute": self.A}))

	def test_a_teacher_a_student_and_another_schools_admin_cannot_reset(self):
		for actor in (self.teacher, self.student):
			with self.assertRaises(frappe.PermissionError):
				self.reset(actor, self.membership(self.student2))
		with self.assertRaises(frappe.DoesNotExistError):
			self.reset(self.admin_b, self.membership(self.student2))  # School B's admin cannot even see School A's people

	def test_a_membership_of_another_institute_is_not_found(self):
		with self.assertRaises(frappe.DoesNotExistError):
			self.reset(self.admin, self.membership(self.shared, inst.TEACHER, self.B))

	def test_an_institute_admin_cannot_reset_a_shared_account_or_an_administrator(self):
		with self.assertRaises(frappe.ValidationError):
			self.reset(self.admin, self.membership(self.shared))  # also a teacher at School B
		with self.assertRaises(frappe.ValidationError):
			self.reset(self.admin, self.membership(self.admin, inst.INSTITUTE_ADMIN))

	def test_the_platform_admin_can_reset_a_shared_account(self):
		out = call("Administrator", api.reset_member_passwords, json.dumps([self.membership(self.shared)]), self.A)
		self.assertEqual(len(out["reset"]), 1)

	def test_a_bad_request_is_refused(self):
		for bad in ("not json", "[]", json.dumps(["x"] * 201)):
			with self.assertRaises(frappe.ValidationError):
				call(self.admin, api.reset_member_passwords, bad)


class TestMembershipAccess(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.A = make_institute("MA-A", "Access School A")
		cls.admin = make_person("ma.admin@codelab.test", cls.A, inst.INSTITUTE_ADMIN)
		cls.student = make_person("ma.student@codelab.test", cls.A, inst.STUDENT, note="Keep this")

	def membership(self, user, role=inst.STUDENT):
		return frappe.db.get_value("Lab Institute Membership", {"user": user, "institute": self.A, "role_in_institute": role})

	def test_an_ended_membership_comes_back_and_keeps_its_note_and_courses(self):
		name = self.membership(self.student)
		inst.end_membership(name)
		self.assertFalse(inst.has_active_membership(self.student, inst.STUDENT, self.A))
		out = call(self.admin, api.set_membership_access, json.dumps([name]))
		self.assertEqual(out["changed"], 1)
		self.assertTrue(inst.has_active_membership(self.student, inst.STUDENT, self.A))
		row = frappe.db.get_value("Lab Institute Membership", name, ["status", "end_date", "note"], as_dict=True)
		self.assertEqual((row.status, row.end_date, row.note), ("Active", None, "Keep this"))
		self.assertIn("Code Lab Student", frappe.get_roles(self.student))

	def test_a_last_day_can_be_set_and_cleared_but_not_in_the_past(self):
		name = self.membership(self.student)
		call(self.admin, api.set_membership_access, json.dumps([name]), "2099-01-31")
		self.assertEqual(str(frappe.db.get_value("Lab Institute Membership", name, "end_date")), "2099-01-31")
		call(self.admin, api.set_membership_access, json.dumps([name]), "")
		self.assertIsNone(frappe.db.get_value("Lab Institute Membership", name, "end_date"))
		with self.assertRaises(frappe.ValidationError):
			call(self.admin, api.set_membership_access, json.dumps([name]), "2001-01-01")

	def test_who_may_do_it(self):
		student_membership = self.membership(self.student)
		with self.assertRaises(frappe.PermissionError):
			call(self.student, api.set_membership_access, json.dumps([student_membership]))
		with self.assertRaises(frappe.ValidationError):
			call(self.admin, api.set_membership_access, json.dumps([self.membership(self.admin, inst.INSTITUTE_ADMIN)]))
		with self.assertRaises(frappe.ValidationError):
			call(self.admin, api.set_membership_access, "[]")
