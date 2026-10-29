"""Stage 1: the institute, membership and class model, the default institute, stamping, and the migration."""

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import add_days, nowdate

from codelab import institutes as inst
from codelab.install import INSTITUTE_ADMIN_ROLE, STUDENT_ROLE, TEACHER_ROLE
from codelab.patches import create_default_institute
from codelab.tests.utils import (
	make_class,
	make_institute,
	make_lesson,
	make_member,
	make_person,
	make_student,
	make_teacher,
	prepare,
)


def roles_of(user):
	return set(frappe.get_all("Has Role", filters={"parent": user, "parenttype": "User"}, pluck="role"))


class TestInstituteModel(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.a = make_institute("T-A", "School A")
		cls.b = make_institute("T-B", "School B")

	# ---- institutes -----------------------------------------------------------
	def test_a_default_institute_always_exists_and_ensure_is_idempotent(self):
		first = inst.ensure_default_institute()
		self.assertEqual(inst.ensure_default_institute(), first)
		self.assertEqual(frappe.db.count("Lab Institute", {"is_default": 1}), 1)

	def test_code_is_checked_and_normalised(self):
		doc = frappe.get_doc({"doctype": "Lab Institute", "code": "my school", "title": "Normalised"}).insert(ignore_permissions=True)
		self.assertEqual(doc.name, "MY-SCHOOL")
		with self.assertRaises(frappe.ValidationError):
			frappe.get_doc({"doctype": "Lab Institute", "code": "x", "title": "Too short"}).insert(ignore_permissions=True)
		with self.assertRaises(frappe.ValidationError):
			frappe.get_doc({"doctype": "Lab Institute", "code": "BAD_CODE!", "title": "Bad characters"}).insert(ignore_permissions=True)

	def test_name_can_change_but_not_the_code(self):
		doc = frappe.get_doc("Lab Institute", self.a)
		doc.title = "School A renamed"
		doc.save(ignore_permissions=True)
		doc.reload()
		self.assertEqual((doc.name, doc.title), ("T-A", "School A renamed"))
		doc.code = "T-A2"
		with self.assertRaises(frappe.ValidationError):
			doc.save(ignore_permissions=True)

	def test_an_institute_with_people_cannot_be_deleted(self):
		code = make_institute("T-DEL")
		make_person("inst.del@codelab.test", code, inst.STUDENT)
		with self.assertRaises(frappe.ValidationError):
			frappe.delete_doc("Lab Institute", code, ignore_permissions=True)

	# ---- memberships ----------------------------------------------------------
	def test_one_membership_per_user_institute_role(self):
		user = make_person("inst.m1@codelab.test", self.a, inst.TEACHER)
		with self.assertRaises(frappe.ValidationError):
			frappe.get_doc(
				{"doctype": "Lab Institute Membership", "user": user, "institute": self.a, "role_in_institute": inst.TEACHER}
			).insert(ignore_permissions=True)

	def test_one_user_can_hold_several_roles_in_several_institutes(self):
		user = make_person("inst.m2@codelab.test", self.a, inst.TEACHER)
		make_member(user, self.b, inst.STUDENT)
		make_member(user, self.a, inst.CERTIFICATE_MANAGER)
		got = {(m.institute, m.role) for m in inst.active_memberships(user)}
		self.assertEqual(got, {(self.a, inst.TEACHER), (self.a, inst.CERTIFICATE_MANAGER), (self.b, inst.STUDENT)})

	def test_roles_follow_memberships_and_ending_removes_them(self):
		user = make_person("inst.m3@codelab.test", self.a, inst.TEACHER)
		self.assertIn(TEACHER_ROLE, roles_of(user))
		name = make_member(user, self.b, inst.INSTITUTE_ADMIN) and frappe.db.get_value(
			"Lab Institute Membership", {"user": user, "institute": self.b}, "name"
		)
		self.assertIn(INSTITUTE_ADMIN_ROLE, roles_of(user))
		inst.end_membership(name)
		self.assertNotIn(INSTITUTE_ADMIN_ROLE, roles_of(user))
		self.assertIn(TEACHER_ROLE, roles_of(user))  # the other membership still needs it
		self.assertEqual(frappe.db.get_value("Lab Institute Membership", name, "end_date"), frappe.utils.getdate(nowdate()))

	def test_a_membership_is_active_only_inside_its_dates_and_while_the_institute_is_active(self):
		user = make_person("inst.m4@codelab.test", self.a, inst.STUDENT, start_date=add_days(nowdate(), 1))
		self.assertFalse(inst.has_active_membership(user))  # starts tomorrow
		frappe.db.set_value("Lab Institute Membership", {"user": user}, "start_date", add_days(nowdate(), -3))
		self.assertTrue(inst.has_active_membership(user))
		frappe.db.set_value("Lab Institute Membership", {"user": user}, "end_date", add_days(nowdate(), -1))
		self.assertFalse(inst.has_active_membership(user))  # ended yesterday
		frappe.db.set_value("Lab Institute Membership", {"user": user}, "end_date", nowdate())
		self.assertTrue(inst.has_active_membership(user))  # today is still the last day
		frappe.db.set_value("Lab Institute", self.a, "status", "Suspended")
		self.assertFalse(inst.has_active_membership(user))
		frappe.db.set_value("Lab Institute", self.a, "status", "Active")

	def test_expire_memberships_never_touches_a_membership_with_no_end_date(self):
		# Frappe treats an empty date as the oldest date in a "<" filter: an open-ended membership must still stay active.
		open_ended = make_person("open.ended@codelab.test", self.a, inst.STUDENT)
		name = frappe.db.get_value("Lab Institute Membership", {"user": open_ended, "institute": self.a})
		self.assertIsNone(frappe.db.get_value("Lab Institute Membership", name, "end_date"))
		inst.expire_memberships()
		self.assertEqual(frappe.db.get_value("Lab Institute Membership", name, "status"), "Active")
		self.assertTrue(inst.has_active_membership(open_ended, inst.STUDENT, self.a))

	def test_expire_memberships_ends_the_ones_past_their_end_date(self):
		user = make_person("inst.m5@codelab.test", self.a, inst.STUDENT, end_date=add_days(nowdate(), -2))
		self.assertEqual(inst.expire_memberships() >= 1, True)
		self.assertEqual(frappe.db.get_value("Lab Institute Membership", {"user": user}, "status"), "Ended")
		self.assertNotIn(STUDENT_ROLE, roles_of(user))

	def test_reactivating_reuses_the_ended_membership(self):
		user = make_person("inst.m6@codelab.test", self.a, inst.STUDENT)
		name = frappe.db.get_value("Lab Institute Membership", {"user": user}, "name")
		inst.end_membership(name)
		again = inst.add_membership(user, self.a, inst.STUDENT, note="Back for the new year")
		self.assertEqual(again, name)
		self.assertTrue(inst.has_active_membership(user, inst.STUDENT, self.a))

	def test_plan_limits_only_warn(self):
		code = make_institute("T-LIM", max_students=1)
		make_person("inst.lim1@codelab.test", code, inst.STUDENT)
		make_person("inst.lim2@codelab.test", code, inst.STUDENT)  # over the limit: allowed
		self.assertEqual(frappe.db.count("Lab Institute Membership", {"institute": code}), 2)

	# ---- legacy accounts ------------------------------------------------------
	def test_a_user_made_with_a_role_and_no_membership_gets_the_default_institute(self):
		user = make_teacher("inst.legacy1@codelab.test")
		self.assertEqual({(m.institute, m.role) for m in inst.active_memberships(user)}, {(inst.default_institute(), inst.TEACHER)})

	def test_an_ended_membership_is_not_recreated_by_a_later_save(self):
		user = make_student("inst.legacy2@codelab.test")
		inst.end_membership(frappe.db.get_value("Lab Institute Membership", {"user": user}, "name"))
		doc = frappe.get_doc("User", user)
		doc.append("roles", {"role": STUDENT_ROLE})
		doc.save(ignore_permissions=True)
		self.assertFalse(inst.has_active_membership(user))

	# ---- classes --------------------------------------------------------------
	def test_a_class_belongs_to_one_institute_and_members_must_match(self):
		teacher = make_person("inst.c.t@codelab.test", self.a, inst.TEACHER)
		student = make_person("inst.c.s@codelab.test", self.a, inst.STUDENT)
		other = make_person("inst.c.o@codelab.test", self.b, inst.STUDENT)
		name = make_class("Class A", teacher, [student], institute=self.a)
		self.assertEqual(frappe.db.get_value("Lab Class", name, "institute"), self.a)
		with self.assertRaises(frappe.ValidationError):
			make_class("Class A2", teacher, [other], institute=self.a)  # a student of another institute
		with self.assertRaises(frappe.ValidationError):
			make_class("Class B", teacher, [], institute=self.b)  # a teacher of another institute
		doc = frappe.get_doc("Lab Class", name)
		doc.institute = self.b
		with self.assertRaises(frappe.ValidationError):
			doc.save(ignore_permissions=True)  # the institute is set once

	def test_a_class_without_an_institute_takes_its_teachers_or_the_default(self):
		teacher = make_person("inst.c2.t@codelab.test", self.b, inst.TEACHER)
		name = make_class("Where am I", teacher)
		self.assertEqual(frappe.db.get_value("Lab Class", name, "institute"), self.b)
		legacy_teacher = make_teacher("inst.c2.l@codelab.test")
		self.assertEqual(frappe.db.get_value("Lab Class", make_class("Legacy", legacy_teacher), "institute"), inst.default_institute())

	def test_co_teachers_reach_the_class(self):
		lead = make_person("inst.co.l@codelab.test", self.a, inst.TEACHER)
		second = make_person("inst.co.s@codelab.test", self.a, inst.TEACHER)
		outsider = make_person("inst.co.o@codelab.test", self.a, inst.TEACHER)
		name = make_class("Shared", lead, [], institute=self.a, co_teachers=[second])
		self.assertTrue(inst.teaches_class(lead, name))
		self.assertTrue(inst.teaches_class(second, name))
		self.assertFalse(inst.teaches_class(outsider, name))
		with self.assertRaises(frappe.ValidationError):
			make_class("Bad co-teacher", lead, [], institute=self.a, co_teachers=[make_person("inst.co.x@codelab.test", self.b, inst.TEACHER)])

	def test_roster_drops_students_whose_membership_ended_but_keeps_the_row(self):
		teacher = make_person("inst.r.t@codelab.test", self.a, inst.TEACHER)
		kept = make_person("inst.r.k@codelab.test", self.a, inst.STUDENT)
		gone = make_person("inst.r.g@codelab.test", self.a, inst.STUDENT)
		name = make_class("Roster", teacher, [kept, gone], institute=self.a)
		self.assertEqual(inst.class_roster([name])[name], [kept, gone])
		inst.end_membership(frappe.db.get_value("Lab Institute Membership", {"user": gone}, "name"))
		self.assertEqual(inst.class_roster([name])[name], [kept])
		self.assertEqual(inst.class_roster([name], active_only=False)[name], [kept, gone])

	# ---- the active institute ---------------------------------------------------
	def test_one_membership_means_no_choice_and_several_remember_the_choice(self):
		user = make_person("inst.ctx@codelab.test", self.a, inst.TEACHER)
		self.assertEqual(inst.active_institute(user), self.a)
		make_member(user, self.b, inst.STUDENT)
		self.assertEqual(inst.active_institute(user), self.a)  # first by name
		inst.set_active_institute(self.b, user)
		self.assertEqual(inst.active_institute(user), self.b)
		self.assertEqual(inst.active_roles(user), {inst.STUDENT})
		inst.end_membership(frappe.db.get_value("Lab Institute Membership", {"user": user, "institute": self.b}, "name"))
		self.assertEqual(inst.active_institute(user), self.a)  # the stored choice is no longer valid

	def test_switching_to_an_institute_without_membership_is_refused(self):
		user = make_person("inst.ctx2@codelab.test", self.a, inst.TEACHER)
		with self.assertRaises(frappe.DoesNotExistError):
			inst.set_active_institute(self.b, user)
		with self.assertRaises(frappe.DoesNotExistError):
			inst.set_active_institute("NO-SUCH", user)

	# ---- stamping new rows ------------------------------------------------------
	def test_new_attempts_progress_and_test_attempts_carry_the_institute(self):
		from codelab.tests.test_permissions import make_attempt, make_progress

		lesson = make_lesson("inst-lesson")
		student = make_person("inst.stamp.s@codelab.test", self.b, inst.STUDENT)
		self.assertEqual(make_attempt(student, lesson).institute, self.b)
		self.assertEqual(make_progress(student, lesson).institute, self.b)

	# ---- the migration ----------------------------------------------------------
	def test_migration_attaches_existing_data_to_the_default_institute_and_can_run_again(self):
		from codelab.tests.test_permissions import make_attempt, make_progress

		lesson = make_lesson("inst-mig-lesson")
		teacher = make_teacher("inst.mig.t@codelab.test")
		student = make_student("inst.mig.s@codelab.test")
		class_name = make_class("Legacy class", teacher, [student])
		attempt = make_attempt(student, lesson)
		progress = make_progress(student, lesson)
		# the state of a site from before institutes: no institute on any row, no memberships for the users
		for doctype, name in (("Lab Class", class_name), ("Lab Task Attempt", attempt.name), ("Lab Task Progress", progress.name)):
			frappe.db.set_value(doctype, name, "institute", None, update_modified=False)
		frappe.db.delete("Lab Institute Membership", {"user": ["in", [teacher, student]]})
		lesson_modified = frappe.db.get_value("Lab Lesson", lesson, "modified")
		attempt_code = frappe.db.get_value("Lab Task Attempt", attempt.name, "code")

		create_default_institute.execute()
		default = inst.default_institute()
		self.assertEqual(frappe.db.get_value("Lab Class", class_name, "institute"), default)
		self.assertEqual(frappe.db.get_value("Lab Task Attempt", attempt.name, "institute"), default)
		self.assertEqual(frappe.db.get_value("Lab Task Progress", progress.name, "institute"), default)
		self.assertEqual({m.role for m in inst.active_memberships(teacher)}, {inst.TEACHER})
		self.assertEqual({m.role for m in inst.active_memberships(student)}, {inst.STUDENT})
		# nothing else changed
		self.assertEqual(frappe.db.get_value("Lab Lesson", lesson, "modified"), lesson_modified)
		self.assertEqual(frappe.db.get_value("Lab Task Attempt", attempt.name, "code"), attempt_code)
		# and it still works after the migration: the class can be saved, the roster reads
		self.assertEqual(inst.class_roster([class_name])[class_name], [student])
		frappe.get_doc("Lab Class", class_name).save(ignore_permissions=True)

		again = inst.attach_existing_data()
		self.assertEqual(again["memberships_created"], 0)
		self.assertEqual(sum(again[d] for d in inst.DATA_DOCTYPES), 0)

	def test_migration_never_moves_rows_that_already_have_an_institute_and_creates_the_default_only_when_needed(self):
		student = make_person("inst.mig2.s@codelab.test", self.a, inst.STUDENT)
		before = frappe.db.count("Lab Institute")
		inst.attach_existing_data()
		self.assertEqual(frappe.db.count("Lab Institute"), before)
		self.assertEqual({m.institute for m in inst.active_memberships(student)}, {self.a})

	def test_the_default_institute_can_be_renamed(self):
		default = inst.default_institute()
		doc = frappe.get_doc("Lab Institute", default)
		old = doc.title
		doc.title = "Afwan Renamed"
		doc.save(ignore_permissions=True)
		self.assertEqual(inst.default_institute(), default)
		self.assertEqual(frappe.db.get_value("Lab Institute", default, "is_default"), 1)
		doc.title = old
		doc.save(ignore_permissions=True)
