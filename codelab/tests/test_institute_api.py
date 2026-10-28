"""Stage 4 (server side): managing institutes, memberships, classes and rosters, and who may do it."""

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab import institutes as inst
from codelab.accounts import must_change_password
from codelab.tests.utils import (
	as_user,
	make_class,
	make_institute,
	make_person,
	make_student,
	prepare,
)


def call(user, fn, *args, **kwargs):
	with as_user(user):
		return fn(*args, **kwargs)


class Base(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.A = make_institute("MG-A", "School A")
		cls.B = make_institute("MG-B", "School B")
		cls.admin_a = make_person("mg.admin.a@codelab.test", cls.A, inst.INSTITUTE_ADMIN)
		cls.admin_b = make_person("mg.admin.b@codelab.test", cls.B, inst.INSTITUTE_ADMIN)
		cls.t1 = make_person("mg.t1@codelab.test", cls.A, inst.TEACHER)
		cls.t2 = make_person("mg.t2@codelab.test", cls.A, inst.TEACHER)
		cls.t_b = make_person("mg.tb@codelab.test", cls.B, inst.TEACHER)
		cls.s1 = make_person("mg.s1@codelab.test", cls.A, inst.STUDENT)
		cls.s2 = make_person("mg.s2@codelab.test", cls.A, inst.STUDENT)
		cls.s3 = make_person("mg.s3@codelab.test", cls.A, inst.STUDENT)
		cls.s_b = make_person("mg.sb@codelab.test", cls.B, inst.STUDENT)
		cls.c1 = make_class("Grade 6A", cls.t1, [cls.s1, cls.s2], institute=cls.A)
		cls.c2 = make_class("Grade 6B", cls.t2, [cls.s3], institute=cls.A)
		cls.c_b = make_class("B class", cls.t_b, [cls.s_b], institute=cls.B)

	def audit(self, institute, action):
		return frappe.db.count("Lab Audit Log", {"institute": institute, "action": action})


class TestInstitutes(Base):
	def test_only_the_platform_admin_creates_lists_and_suspends(self):
		for user in (self.admin_a, self.t1, self.s1):
			for fn, args in ((api.list_institutes, ()), (api.set_institute_status, (self.A, "Suspended")), (api.save_institute, ({"title": "X", "code": "XX"},))):
				with self.assertRaises(frappe.PermissionError):
					call(user, fn, *args)
		rows = call("Administrator", api.list_institutes)
		self.assertTrue({self.A, self.B} <= {r["name"] for r in rows})

	def test_creating_an_institute_makes_its_branding_and_writes_the_audit_line(self):
		data = {
			"code": "mg new", "title": "New School", "contact_email": "office@new.example", "plan": "Pilot", "max_students": 50, "max_teachers": 5,
			"branding": {"short_name": "New School", "accent_primary": "#112233", "signatory_name": "A. Principal", "signatory_title": "Principal", "id_prefix": "NS"},
		}
		out = call("Administrator", api.save_institute, data)
		self.assertEqual(out["name"], "MG-NEW")
		self.assertEqual(out["branding"]["signatory_name"], "A. Principal")
		self.assertEqual(out["branding"]["accent_primary"], "#112233")
		self.assertEqual(out["branding"]["id_prefix"], "NS")
		org = frappe.db.get_value("Lab Institute", "MG-NEW", "certificate_organisation")
		self.assertEqual(frappe.db.get_value("Lab Organisation", org, "signatory_title"), "Principal")
		self.assertEqual(self.audit("MG-NEW", "institute created"), 1)

	def test_the_code_must_be_valid_and_unique(self):
		with self.assertRaises(frappe.ValidationError):
			call("Administrator", api.save_institute, {"code": "!", "title": "Bad"})
		with self.assertRaises(frappe.DuplicateEntryError):
			call("Administrator", api.save_institute, {"code": self.A, "title": "Same code"})

	def test_suspending_blocks_the_people_and_activating_restores_them(self):
		code = make_institute("MG-SUS", "Suspend me")
		teacher = make_person("mg.sus.t@codelab.test", code, inst.TEACHER)
		call("Administrator", api.set_institute_status, code, "Suspended")
		with self.assertRaises(frappe.PermissionError):
			call(teacher, api.get_session)
		call("Administrator", api.set_institute_status, code, "Active")
		self.assertEqual(call(teacher, api.get_session)["institute"]["name"], code)
		self.assertEqual(self.audit(code, "institute suspended"), 1)

	def test_usage_counts_active_people_and_keeps_practice_accounts_apart(self):
		code = make_institute("MG-USE", "Usage", max_students=1)
		make_person("mg.use.s1@codelab.test", code, inst.STUDENT)
		make_person("mg.use.s2@codelab.test", code, inst.STUDENT)
		make_person("mg.use.intern@codelab.test", code, inst.STUDENT, is_practice=1, note="Intern, practice only")
		make_person("mg.use.t@codelab.test", code, inst.TEACHER)
		row = next(r for r in call("Administrator", api.list_institutes) if r["name"] == code)
		self.assertEqual((row["counts"]["students"], row["counts"]["practice_students"], row["counts"]["teachers"]), (2, 1, 1))
		self.assertEqual(row["warnings"], ["students"])  # a soft warning, nothing was blocked

	def test_an_institute_admin_changes_contact_and_look_but_not_the_signatory_plan_or_status(self):
		with as_user(self.admin_a):
			out = api.save_institute({"address": "1 Main Road", "branding": {"accent_primary": "#445566", "footer_text": "Hello"}})
		self.assertEqual(out["address"], "1 Main Road")
		self.assertEqual(out["branding"]["accent_primary"], "#445566")
		for forbidden in ({"status": "Suspended"}, {"max_students": 9999}, {"branding": {"signatory_name": "Someone"}}, {"title": "Renamed"}):
			with self.assertRaises(frappe.PermissionError):
				call(self.admin_a, api.save_institute, forbidden)
		self.assertEqual(frappe.db.get_value("Lab Institute", self.A, "status"), "Active")

	def test_an_institute_admin_cannot_touch_another_institute(self):
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin_a, api.save_institute, {"address": "x"}, self.B)
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin_a, api.get_institute, self.B)
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin_a, api.list_memberships, None, None, None, self.B)

	def test_adding_the_first_institute_admin_for_an_existing_and_a_new_account(self):
		code = make_institute("MG-FIRST", "First admin school")
		existing = make_student("mg.first.exist@codelab.test")
		out = call("Administrator", api.add_institute_admin, code, existing)
		self.assertFalse(out["created_account"])
		self.assertTrue(inst.has_membership_in(existing, code, inst.INSTITUTE_ADMIN))
		out = call("Administrator", api.add_institute_admin, code, "mg.first.new@codelab.test", "New Admin")
		self.assertTrue(out["created_account"])
		self.assertGreaterEqual(len(out["temporary_password"]), 10)
		self.assertTrue(must_change_password("mg.first.new@codelab.test"))
		self.assertTrue(inst.has_membership_in("mg.first.new@codelab.test", code, inst.INSTITUTE_ADMIN))
		with self.assertRaises(frappe.ValidationError):
			call("Administrator", api.add_institute_admin, code, "not-a-user")  # no email, no name: refused rather than guessed
		# the password is nowhere in the audit trail
		for line in frappe.get_all("Lab Audit Log", filters={"institute": code}, fields=["detail"]):
			self.assertNotIn(out["temporary_password"], line.detail or "")


class TestMemberships(Base):
	def test_an_institute_admin_lists_their_own_institutes_people_only(self):
		names = {m["user"] for m in call(self.admin_a, api.list_memberships)}
		self.assertTrue({self.t1, self.s1, self.admin_a} <= names)
		self.assertTrue({self.t_b, self.s_b, self.admin_b}.isdisjoint(names))
		teachers = {m["user"] for m in call(self.admin_a, api.list_memberships, "Teacher", "Active")}
		self.assertTrue({self.t1, self.t2} <= teachers)
		self.assertNotIn(self.s1, teachers)

	def test_adding_by_username_or_email_a_second_role_and_ending(self):
		person = make_person("mg.m1@codelab.test", self.B, inst.STUDENT)
		frappe.db.set_value("User", person, "username", "mg.m1")
		out = call(self.admin_a, api.save_membership, "mg.m1", "Teacher", 0, "Visiting teacher")
		name = out["membership"]
		self.assertTrue(inst.has_membership_in(person, self.A, inst.TEACHER))
		self.assertEqual(self.audit(self.A, "membership added") >= 1, True)
		call(self.admin_a, api.end_institute_membership, name)
		self.assertFalse(inst.has_membership_in(person, self.A, inst.TEACHER))
		self.assertTrue(inst.has_membership_in(person, self.B, inst.STUDENT))  # the other institute is untouched
		# adding again reactivates the same membership: still one per (user, institute, role)
		again = call(self.admin_a, api.save_membership, person, "Teacher")
		self.assertEqual(again["membership"], name)

	def test_an_institute_admin_cannot_end_another_institutes_membership_or_use_unknown_users(self):
		name = frappe.db.get_value("Lab Institute Membership", {"user": self.t_b, "institute": self.B}, "name")
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin_a, api.end_institute_membership, name)
		self.assertTrue(inst.has_membership_in(self.t_b, self.B, inst.TEACHER))
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin_a, api.save_membership, "nobody@codelab.test", "Student")
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin_a, api.save_membership, "mg", "Student")  # no partial matching of usernames

	def test_teachers_and_students_cannot_manage_memberships(self):
		for user in (self.t1, self.s1):
			with self.assertRaises(frappe.PermissionError):
				call(user, api.save_membership, self.s3, "Teacher")
			with self.assertRaises(frappe.PermissionError):
				call(user, api.list_memberships)

	def test_an_institute_admin_cannot_end_their_own_admin_membership(self):
		name = frappe.db.get_value("Lab Institute Membership", {"user": self.admin_b, "institute": self.B}, "name")
		with self.assertRaises(frappe.ValidationError):
			call(self.admin_b, api.end_institute_membership, name)
		self.assertTrue(inst.has_membership_in(self.admin_b, self.B, inst.INSTITUTE_ADMIN))


class TestClassesAndRosters(Base):
	def test_creating_and_changing_a_class_with_co_teachers_and_the_practice_flag(self):
		out = call(self.admin_a, api.save_class, {"title": "New class", "grade": 7, "academic_year": "2026-27", "teacher": self.t1, "teachers": [self.t2], "is_practice": 1})
		self.assertEqual(out["is_practice"], True)
		self.assertEqual({t["user"] for t in out["teachers"]}, {self.t1, self.t2})
		self.assertEqual(frappe.db.get_value("Lab Class", out["name"], "institute"), self.A)
		changed = call(self.admin_a, api.save_class, {"name": out["name"], "title": "Renamed", "is_practice": 0})
		self.assertEqual((changed["title"], changed["is_practice"]), ("Renamed", False))
		with self.assertRaises(frappe.ValidationError):
			call(self.admin_a, api.save_class, {"title": "Wrong teacher", "teacher": self.t_b})  # a teacher of another institute

	def test_an_admin_cannot_change_or_create_in_another_institute(self):
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin_a, api.save_class, {"name": self.c_b, "title": "Hijacked"})
		self.assertEqual(frappe.db.get_value("Lab Class", self.c_b, "title"), "B class")
		for user in (self.t1, self.s1):
			with self.assertRaises(frappe.PermissionError):
				call(user, api.save_class, {"title": "Mine", "teacher": self.t1})

	def test_archiving_keeps_the_history_and_hides_the_class_from_daily_lists(self):
		name = make_class("To archive", self.t1, [self.s1], institute=self.A)
		call(self.admin_a, api.archive_class, name)
		self.assertEqual(frappe.db.get_value("Lab Class", name, "status"), "Archived")
		self.assertEqual(inst.class_roster([name])[name], [self.s1])  # the roster stays
		self.assertNotIn(name, {c["name"] for c in call(self.t1, api.get_my_classes)})
		self.assertIn(name, {c["name"] for c in call(self.admin_a, api.get_institute_admin_overview)["classes"]})
		with self.assertRaises(frappe.ValidationError):
			call(self.admin_a, api.add_class_students, name, [self.s2])
		call(self.admin_a, api.archive_class, name, 0)
		self.assertIn(name, {c["name"] for c in call(self.t1, api.get_my_classes)})

	def test_adding_students_reports_who_could_not_be_added_and_why(self):
		out = call(self.admin_a, api.add_class_students, self.c1, [self.s3, self.s_b, self.s1, "ghost@codelab.test", self.t1])
		self.assertEqual(out["added"], [self.s3])
		reasons = {r["user"]: r["reason"] for r in out["skipped"]}
		self.assertEqual(reasons[self.s_b], "not_a_student_here")
		self.assertEqual(reasons[self.s1], "already_in_class")
		self.assertEqual(reasons["ghost@codelab.test"], "unknown")
		self.assertEqual(reasons[self.t1], "not_a_student_here")
		self.assertEqual(frappe.db.get_value("Lab Class Student", {"parent": self.c_b, "student": self.s3}, "name"), None)

	def test_moving_a_student_between_classes_changes_both_rosters_together(self):
		a = make_class("From", self.t1, [self.s1], institute=self.A)
		b = make_class("To", self.t2, [], institute=self.A)
		out = call(self.admin_a, api.move_class_student, self.s1, a, b)
		self.assertEqual((out["from"], out["to"]), (a, b))
		self.assertEqual(inst.class_roster([a, b]), {a: [], b: [self.s1]})
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin_a, api.move_class_student, self.s1, a, b)  # no longer in the source
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin_a, api.move_class_student, self.s_b, self.c_b, b)  # another institute's class is out of reach
		self.assertEqual(self.audit(self.A, "student moved between classes") >= 1, True)

	def test_removing_a_student_keeps_their_attempts(self):
		from codelab.tests.test_permissions import make_attempt
		from codelab.tests.utils import make_lesson

		lesson = make_lesson("mg-lesson")
		name = make_class("Remove", self.t1, [self.s2], institute=self.A)
		attempt = make_attempt(self.s2, lesson)
		call(self.admin_a, api.remove_class_student, name, self.s2)
		self.assertEqual(inst.class_roster([name])[name], [])
		self.assertTrue(frappe.db.exists("Lab Task Attempt", attempt.name))

	def test_a_teacher_edits_a_roster_only_when_the_institute_allows_it(self):
		with self.assertRaises(frappe.PermissionError):
			call(self.t1, api.add_class_students, self.c1, [self.s3])
		self.assertFalse(call(self.t1, api.get_class_page, self.c1)["can_edit_roster"])
		frappe.db.set_value("Lab Institute", self.A, "teachers_may_edit_rosters", 1)
		try:
			self.assertTrue(call(self.t1, api.get_class_page, self.c1)["can_edit_roster"])
			self.assertEqual(call(self.t1, api.add_class_students, self.c1, [self.s3])["added"], [self.s3])
			call(self.t1, api.remove_class_student, self.c1, self.s3)
			# still only their own classes
			with self.assertRaises(frappe.DoesNotExistError):
				call(self.t1, api.add_class_students, self.c2, [self.s1])
			with self.assertRaises(frappe.DoesNotExistError):
				call(self.t1, api.add_class_students, self.c_b, [self.s1])
			candidates = {c["user"] for c in call(self.t1, api.get_roster_candidates, self.c1)}
			self.assertIn(inst.handle_for(self.s3), candidates)  # a teacher gets usernames
			self.assertNotIn(inst.handle_for(self.s_b), candidates)  # never another institute's students
		finally:
			frappe.db.set_value("Lab Institute", self.A, "teachers_may_edit_rosters", 0)

	def test_the_class_page_has_the_roster_progress_and_tests_for_the_teacher_only(self):
		mine = make_class("Page class", self.t1, [self.s1, self.s2], institute=self.A)
		page = call(self.t1, api.get_class_page, mine)
		self.assertEqual({s["user"] for s in page["students"]}, {inst.handle_for(self.s1), inst.handle_for(self.s2)})
		self.assertEqual(page["class"]["name"], mine)
		self.assertIn("courses", page)
		for other in (self.c2, self.c_b):
			with self.assertRaises(frappe.DoesNotExistError):
				call(self.t1, api.get_class_page, other)
		with self.assertRaises(frappe.PermissionError):
			call(self.s1, api.get_class_page, mine)

	def test_the_audit_log_is_readable_by_the_institutes_admin_only(self):
		call(self.admin_a, api.archive_class, make_class("Audit me", self.t1, [], institute=self.A))
		lines = call(self.admin_a, api.get_audit_log)
		self.assertTrue(lines and all(x["actor_name"] for x in lines))
		self.assertEqual({x["name"] for x in lines} & {x.name for x in frappe.get_all("Lab Audit Log", filters={"institute": self.B})}, set())
		for user in (self.t1, self.s1):
			with self.assertRaises(frappe.PermissionError):
				call(user, api.get_audit_log)
		# the Frappe layer agrees
		with as_user(self.admin_a):
			self.assertTrue(all(r.institute == self.A for r in frappe.get_list("Lab Audit Log", fields=["institute"], limit_page_length=0)))
		with as_user(self.admin_b):
			self.assertTrue(all(r.institute == self.B for r in frappe.get_list("Lab Audit Log", fields=["institute"], limit_page_length=0)))
