"""Stage 2: every endpoint and list is scoped by the caller's active membership and institute.

Two institutes, A and B. In A: an institute admin, two teachers with a class each, a certificate manager, students. In B: a teacher and a
student. One person (`dual`) is a teacher at A and a student at B. The tests call the real whitelisted functions as each user.
"""

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab import institutes as inst
from codelab.assess import student as student_test_api
from codelab.assess import teacher as test_api
from codelab.certificates import api as certificate_api
from codelab.tests.test_permissions import make_attempt, make_progress
from codelab.tests.utils import (
	as_user,
	make_class,
	make_institute,
	make_lesson,
	make_member,
	make_organisation,
	make_person,
	make_test,
	prepare,
)

LESSON = "ip-lesson"


def membership_name(user, institute, role):
	return frappe.db.get_value("Lab Institute Membership", {"user": user, "institute": institute, "role_in_institute": role}, "name")


def make_certificate(student, class_name, status="Draft", suffix="1"):
	institute = frappe.db.get_value("Lab Class", class_name, "institute")
	course = "ip-course"
	if not frappe.db.exists("Lab Course", course):
		from codelab.tests.utils import make_course

		make_course(course, "IP Course")
	return (
		frappe.get_doc(
			{
				"doctype": "Lab Certificate",
				"certificate_id": f"IP-2026-0000{suffix}-ABCD",
				"status": status,
				"student": student,
				"full_name": student,
				"course": course,
				"lab_class": class_name,
				"institute": institute,
				"organisation": make_organisation(),
			}
		)
		.insert(ignore_permissions=True)
		.name
	)


class InstituteCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.A = make_institute("IP-A", "Institute A")
		cls.B = make_institute("IP-B", "Institute B")
		cls.lesson = make_lesson(LESSON)
		cls.admin_a = make_person("ip.admin.a@codelab.test", cls.A, inst.INSTITUTE_ADMIN)
		cls.cm_a = make_person("ip.cm.a@codelab.test", cls.A, inst.CERTIFICATE_MANAGER)
		cls.t1 = make_person("ip.t1@codelab.test", cls.A, inst.TEACHER)
		cls.t2 = make_person("ip.t2@codelab.test", cls.A, inst.TEACHER)
		cls.s1 = make_person("ip.s1@codelab.test", cls.A, inst.STUDENT)
		cls.s2 = make_person("ip.s2@codelab.test", cls.A, inst.STUDENT)
		cls.s3 = make_person("ip.s3@codelab.test", cls.A, inst.STUDENT)
		cls.t_b = make_person("ip.tb@codelab.test", cls.B, inst.TEACHER)
		cls.s_b = make_person("ip.sb@codelab.test", cls.B, inst.STUDENT)
		cls.admin_b = make_person("ip.admin.b@codelab.test", cls.B, inst.INSTITUTE_ADMIN)
		cls.dual = make_person("ip.dual@codelab.test", cls.A, inst.TEACHER)
		make_member(cls.dual, cls.B, inst.STUDENT)
		cls.class_a1 = make_class("A1", cls.t1, [cls.s1, cls.s2], institute=cls.A, co_teachers=[cls.dual])
		cls.class_a2 = make_class("A2", cls.t2, [cls.s3], institute=cls.A)
		cls.class_b1 = make_class("B1", cls.t_b, [cls.s_b, cls.dual], institute=cls.B)
		cls.attempts = {u: make_attempt(u, cls.lesson) for u in (cls.s1, cls.s2, cls.s3, cls.s_b)}
		# the dual user is only a student at B, so their own attempts belong to B whichever institute they have open
		cls.dual_attempt = make_attempt(cls.dual, cls.lesson)
		for u in (cls.s1, cls.s3, cls.s_b):
			make_progress(u, cls.lesson)
		cls.test_a1 = make_test(cls.t1, [cls.class_a1], title="A1 test").name
		cls.test_a2 = make_test(cls.t2, [cls.class_a2], title="A2 test").name
		cls.test_b1 = make_test(cls.t_b, [cls.class_b1], title="B1 test").name
		cls.cert_a1 = make_certificate(cls.s1, cls.class_a1, suffix="1")
		cls.cert_a2 = make_certificate(cls.s3, cls.class_a2, suffix="2")
		cls.cert_b1 = make_certificate(cls.s_b, cls.class_b1, suffix="3")

	def names(self, doctype, user):
		with as_user(user):
			try:
				return {r.name for r in frappe.get_list(doctype, fields=["name"], limit_page_length=0)}
			except frappe.PermissionError:
				return set()  # no role left at all: nothing readable


class TestStampedRows(InstituteCase):
	def test_rows_carry_the_institute_of_their_class_test_or_student(self):
		self.assertEqual(self.attempts[self.s1].institute, self.A)
		self.assertEqual(self.attempts[self.s_b].institute, self.B)
		self.assertEqual(frappe.db.get_value("Lab Test", self.test_a1, "institute"), self.A)
		self.assertEqual(frappe.db.get_value("Lab Test", self.test_b1, "institute"), self.B)
		self.assertEqual(frappe.db.get_value("Lab Certificate", self.cert_b1, "institute"), self.B)

	def test_a_test_cannot_mix_institutes(self):
		with self.assertRaises(frappe.ValidationError):
			make_test(self.admin_a, [self.class_a1, self.class_b1], title="Mixed")


class TestTeacherScope(InstituteCase):
	def test_a_teacher_lists_only_their_own_classes(self):
		with as_user(self.t1):
			self.assertEqual({c["name"] for c in api.get_my_classes()}, {self.class_a1})
		with as_user(self.t2):
			self.assertEqual({c["name"] for c in api.get_my_classes()}, {self.class_a2})
		with as_user(self.t_b):
			self.assertEqual({c["name"] for c in api.get_my_classes()}, {self.class_b1})

	def test_a_co_teacher_reaches_the_class(self):
		with as_user(self.dual):
			self.assertEqual({c["name"] for c in api.get_my_classes()}, {self.class_a1})

	def test_class_endpoints_answer_not_found_for_another_class_or_institute(self):
		with as_user(self.t1):
			api.get_class_overview(self.class_a1)  # own class works
			for other in (self.class_a2, self.class_b1):
				with self.assertRaises(frappe.DoesNotExistError):
					api.get_class_overview(other)
				with self.assertRaises(frappe.DoesNotExistError):
					api.get_class_heatmap(other)
				with self.assertRaises(frappe.DoesNotExistError):
					api.get_student_attempts(other, self.s3)
				with self.assertRaises(frappe.DoesNotExistError):
					api.set_class_options(other, rewards_enabled=0)
				with self.assertRaises(frappe.DoesNotExistError):
					certificate_api.get_class_certificates(other)
				with self.assertRaises((frappe.DoesNotExistError, frappe.PermissionError)):
					certificate_api.download_class_zip(other)  # a teacher is not a manager at all

	def test_a_student_of_another_class_cannot_be_asked_for_through_my_class(self):
		with as_user(self.t1):
			with self.assertRaises(frappe.DoesNotExistError):
				api.get_student_attempts(self.class_a1, self.s3)
			with self.assertRaises(frappe.DoesNotExistError):
				api.get_heatmap_cell(self.class_a1, self.s3, self.lesson, "task1")

	def test_attempt_code_is_only_for_students_of_my_classes_in_my_institute(self):
		with as_user(self.t1):
			self.assertEqual(api.get_attempt_code(self.attempts[self.s1].name)["student"], inst.handle_for(self.s1))
			for other in (self.s3, self.s_b):
				with self.assertRaises(frappe.DoesNotExistError):
					api.get_attempt_code(self.attempts[other].name)

	def test_frappe_lists_follow_the_same_rules(self):
		self.assertEqual(self.names("Lab Task Attempt", self.t1), {self.attempts[self.s1].name, self.attempts[self.s2].name})
		self.assertEqual(self.names("Lab Task Attempt", self.t_b), {self.attempts[self.s_b].name, self.dual_attempt.name})  # dual is on B1's roster
		self.assertEqual(self.names("Lab Class", self.t1), {self.class_a1})
		self.assertEqual(self.names("Lab Test", self.t1), {self.test_a1})
		self.assertEqual(self.names("Lab Test", self.t_b), {self.test_b1})
		self.assertEqual(self.names("Lab Certificate", self.t1), {self.cert_a1})
		with as_user(self.t1):
			self.assertFalse(frappe.has_permission("Lab Task Attempt", "read", self.attempts[self.s3].name))
			self.assertFalse(frappe.has_permission("Lab Task Attempt", "read", self.attempts[self.s_b].name))
			self.assertFalse(frappe.has_permission("Lab Class", "read", self.class_b1))
			self.assertFalse(frappe.has_permission("Lab Certificate", "read", self.cert_b1))

	def test_tests_and_results_stay_inside_the_institute_and_the_owner(self):
		with as_user(self.t1):
			self.assertEqual({t["id"] for t in test_api.list_tests()}, {self.test_a1})
			test_api.get_test_results(self.test_a1)
			for other in (self.test_a2, self.test_b1):
				with self.assertRaises(frappe.DoesNotExistError):
					test_api.get_test_results(other)
				with self.assertRaises(frappe.DoesNotExistError):
					test_api.get_test(other)

	def test_a_teacher_cannot_give_a_test_to_another_teachers_class(self):
		with self.assertRaises(frappe.ValidationError):
			make_test(self.t1, [self.class_a2], title="Not mine")
		with self.assertRaises(frappe.ValidationError):
			make_test(self.t1, [self.class_b1], title="Not even my institute")

	def test_certificates_for_a_teacher(self):
		with as_user(self.t1):
			self.assertEqual({r["name"] for r in certificate_api.list_certificates()["rows"]}, {self.cert_a1})
			self.assertEqual(certificate_api.list_certificates({"class_name": self.class_b1})["rows"], [])
			with self.assertRaises(frappe.DoesNotExistError):
				certificate_api.download_certificate(self.cert_b1)

	def test_a_teacher_has_no_admin_pages(self):
		with as_user(self.t1):
			for call in (certificate_api.get_certificate_overview, lambda: certificate_api.approve_certificates([self.cert_a1])):
				with self.assertRaises(frappe.PermissionError):
					call()


class TestInstituteAdminScope(InstituteCase):
	def test_an_institute_admin_sees_the_whole_institute_and_nothing_else(self):
		with as_user(self.admin_a):
			self.assertEqual({c["name"] for c in api.get_my_classes()}, {self.class_a1, self.class_a2})
			api.get_class_overview(self.class_a2)
			with self.assertRaises(frappe.DoesNotExistError):
				api.get_class_overview(self.class_b1)
			self.assertEqual({t["id"] for t in test_api.list_tests()}, {self.test_a1, self.test_a2})
			with self.assertRaises(frappe.DoesNotExistError):
				test_api.get_test_results(self.test_b1)
		self.assertEqual(self.names("Lab Task Attempt", self.admin_a), {self.attempts[u].name for u in (self.s1, self.s2, self.s3)})
		self.assertEqual(self.names("Lab Class", self.admin_a), {self.class_a1, self.class_a2})
		self.assertEqual(self.names("Lab Certificate", self.admin_a), {self.cert_a1, self.cert_a2})

	def test_the_other_institutes_admin_sees_the_other_institute(self):
		self.assertEqual(self.names("Lab Class", self.admin_b), {self.class_b1})
		self.assertEqual(self.names("Lab Certificate", self.admin_b), {self.cert_b1})

	def test_an_institute_admin_manages_certificates_of_their_institute_only(self):
		with as_user(self.admin_a):
			rows = certificate_api.list_certificates()["rows"]
			self.assertEqual({r["name"] for r in rows}, {self.cert_a1, self.cert_a2})
			overview = certificate_api.get_certificate_overview()
			self.assertEqual({c["name"] for c in overview["classes"]}, {self.class_a1, self.class_a2})
			for call in (
				lambda: certificate_api.revoke_certificate(self.cert_b1, "No"),
				lambda: certificate_api.reissue_certificate(self.cert_b1),
				lambda: certificate_api.approve_certificates([self.cert_a1, self.cert_b1]),
				lambda: certificate_api.preview_certificate(self.cert_b1),
			):
				with self.assertRaises(frappe.DoesNotExistError):
					call()
		self.assertEqual(frappe.db.get_value("Lab Certificate", self.cert_a1, "status"), "Draft")  # the mixed batch changed nothing

	def test_a_certificate_manager_is_scoped_to_their_institute(self):
		with as_user(self.cm_a):
			self.assertEqual({r["name"] for r in certificate_api.list_certificates()["rows"]}, {self.cert_a1, self.cert_a2})
			with self.assertRaises(frappe.DoesNotExistError):
				certificate_api.download_certificate(self.cert_b1)
		self.assertEqual(self.names("Lab Certificate", self.cm_a), {self.cert_a1, self.cert_a2})

	def test_an_institute_admin_cannot_use_the_platform_admin_calls(self):
		with as_user(self.admin_a):
			with self.assertRaises(frappe.PermissionError):
				api.import_lessons()


class TestStudentScope(InstituteCase):
	def test_a_student_sees_only_their_own_rows(self):
		self.assertEqual(self.names("Lab Task Attempt", self.s1), {self.attempts[self.s1].name})
		with as_user(self.s1):
			self.assertEqual({c["name"] for c in certificate_api.get_my_certificates()}, set())  # a Draft is never shown
			for call in (api.get_my_classes, lambda: api.get_class_overview(self.class_a1), lambda: test_api.list_tests()):
				with self.assertRaises(frappe.PermissionError):
					call()

	def test_a_student_only_sees_tests_of_their_own_classes_in_their_institute(self):
		with as_user(self.s_b):
			tests = {t["id"] for t in student_test_api.student_tests(self.s_b)}
		self.assertEqual(tests, {self.test_b1})
		with as_user(self.s1):
			self.assertEqual({t["id"] for t in student_test_api.student_tests(self.s1)}, {self.test_a1})
			with self.assertRaises(frappe.DoesNotExistError):
				api.get_test_intro(self.test_b1)


class TestTwoContexts(InstituteCase):
	"""One person: teacher at A, student at B. Each context shows only that institute's data and role."""

	def tearDown(self):
		inst.clear_active_institute(self.dual)
		super().tearDown()

	def test_in_institute_a_they_are_a_teacher(self):
		inst.set_active_institute(self.A, self.dual)
		with as_user(self.dual):
			session = api.get_session()
			self.assertEqual(session["role"], "teacher")
			self.assertEqual(session["institute"]["name"], self.A)
			self.assertEqual({c["name"] for c in api.get_my_classes()}, {self.class_a1})
		self.assertEqual(self.names("Lab Task Attempt", self.dual), {self.attempts[self.s1].name, self.attempts[self.s2].name})

	def test_in_institute_b_they_are_only_a_student(self):
		inst.set_active_institute(self.B, self.dual)
		with as_user(self.dual):
			session = api.get_session()
			self.assertEqual(session["role"], "student")
			self.assertEqual(session["institute"]["name"], self.B)
			with self.assertRaises(frappe.PermissionError):
				api.get_my_classes()
			with self.assertRaises(frappe.PermissionError):
				api.get_class_overview(self.class_a1)
			with self.assertRaises(frappe.PermissionError):
				test_api.list_tests()
			self.assertEqual({t["id"] for t in student_test_api.student_tests(self.dual)}, {self.test_b1})
		# only their own data in B; none of A's students
		self.assertEqual(self.names("Lab Task Attempt", self.dual), {self.dual_attempt.name})
		self.assertEqual(self.names("Lab Class", self.dual), set())

	def test_switching_is_checked_on_the_server(self):
		with as_user(self.dual):
			self.assertEqual(api.switch_institute(self.B)["institute"]["name"], self.B)
			self.assertEqual(api.switch_institute(self.A)["institute"]["name"], self.A)
		with as_user(self.t1):
			with self.assertRaises(frappe.DoesNotExistError):
				api.switch_institute(self.B)  # no membership there
			self.assertEqual(inst.active_institute(self.t1), self.A)

	def test_the_session_lists_the_institutes_and_roles_for_the_switcher(self):
		with as_user(self.dual):
			rows = {r["institute"]: r for r in api.get_session()["institutes"]}
		self.assertEqual(set(rows), {self.A, self.B})
		self.assertEqual(rows[self.A]["roles"], [inst.TEACHER])
		self.assertEqual(rows[self.B]["roles"], [inst.STUDENT])


class TestEndedAndSuspended(InstituteCase):
	def test_ending_a_teachers_membership_removes_access_at_once(self):
		teacher = make_person("ip.end.t@codelab.test", self.A, inst.TEACHER)
		name = make_class("Ending", teacher, [self.s1], institute=self.A)
		with as_user(teacher):
			self.assertEqual({c["name"] for c in api.get_my_classes()}, {name})
			inst.end_membership(membership_name(teacher, self.A, inst.TEACHER))
			with self.assertRaises(frappe.PermissionError):
				api.get_my_classes()
			with self.assertRaises(frappe.PermissionError):
				api.get_class_overview(name)
		self.assertEqual(self.names("Lab Class", teacher), set())

	def test_ending_a_students_membership_removes_their_access_and_hides_them_from_the_roster_but_keeps_the_data(self):
		student = make_person("ip.end.s@codelab.test", self.A, inst.STUDENT)
		class_name = make_class("Ending S", self.t1, [student], institute=self.A)
		attempt = make_attempt(student, self.lesson)
		with as_user(self.t1):
			self.assertIn(inst.handle_for(student), {s["user"] for s in api.get_class_overview(class_name)["students"]})
		inst.end_membership(membership_name(student, self.A, inst.STUDENT))
		with as_user(student):
			with self.assertRaises(frappe.PermissionError):
				api.get_home()
		with as_user(self.t1):
			self.assertNotIn(inst.handle_for(student), {s["user"] for s in api.get_class_overview(class_name)["students"]})
			with self.assertRaises(frappe.DoesNotExistError):
				api.get_attempt_code(attempt.name)
		self.assertEqual(self.names("Lab Task Attempt", student), set())
		self.assertTrue(frappe.db.exists("Lab Task Attempt", attempt.name))  # retained
		self.assertIn(attempt.name, self.names("Lab Task Attempt", self.admin_a))  # the institute still has it

	def test_a_suspended_institute_blocks_its_people(self):
		code = make_institute("IP-SUSP", "Suspended soon")
		teacher = make_person("ip.susp.t@codelab.test", code, inst.TEACHER)
		student = make_person("ip.susp.s@codelab.test", code, inst.STUDENT)
		name = make_class("Susp", teacher, [student], institute=code)
		with as_user(teacher):
			self.assertEqual({c["name"] for c in api.get_my_classes()}, {name})
		frappe.db.set_value("Lab Institute", code, "status", "Suspended")
		for user in (teacher, student):
			with as_user(user):
				with self.assertRaises(frappe.PermissionError):
					api.get_session()
				with self.assertRaises(frappe.PermissionError):
					api.get_home()
		self.assertEqual(self.names("Lab Class", teacher), set())
		with as_user("Administrator"):
			self.assertIn(name, {r.name for r in frappe.get_list("Lab Class", limit_page_length=0)})  # the platform admin still sees it
		frappe.db.set_value("Lab Institute", code, "status", "Active")
		with as_user(teacher):
			self.assertEqual({c["name"] for c in api.get_my_classes()}, {name})

	def test_a_user_in_two_institutes_loses_only_the_suspended_one(self):
		code = make_institute("IP-SUSP2", "Suspended too")
		user = make_person("ip.two@codelab.test", code, inst.TEACHER)
		make_member(user, self.A, inst.STUDENT)
		frappe.db.set_value("Lab Institute", code, "status", "Suspended")
		self.assertEqual(inst.active_institute(user), self.A)
		frappe.db.set_value("Lab Institute", code, "status", "Active")


class TestPlatformAdmin(InstituteCase):
	def test_the_platform_admin_sees_everything(self):
		with as_user("Administrator"):
			self.assertEqual({c["name"] for c in api.get_my_classes()} >= {self.class_a1, self.class_a2, self.class_b1}, True)
			api.get_class_overview(self.class_b1)
			self.assertEqual({r["name"] for r in certificate_api.list_certificates()["rows"]} >= {self.cert_a1, self.cert_b1}, True)
		self.assertTrue({self.attempts[self.s_b].name, self.attempts[self.s1].name} <= self.names("Lab Task Attempt", "Administrator"))
