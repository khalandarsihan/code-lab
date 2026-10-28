"""Which courses a student may open (a list on their Student membership; empty = every course), and the typing suggestions in Add a role."""

import json

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab import institutes as inst
from codelab.tests.utils import as_user, make_course, make_institute, make_lesson, make_person, prepare


def call(user, fn, *args, **kwargs):
	with as_user(user):
		return fn(*args, **kwargs)


class TestCourseAccess(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.A = make_institute("CA-A", "Course School A")
		cls.B = make_institute("CA-B", "Course School B")
		cls.c1 = make_course("ca-python", "CA Python", sequence=1)
		cls.c2 = make_course("ca-web", "CA Web", sequence=2)
		cls.l1 = make_lesson("ca-l1", course=cls.c1)
		cls.l2 = make_lesson("ca-l2", course=cls.c2)
		cls.admin = make_person("ca.admin@codelab.test", cls.A, inst.INSTITUTE_ADMIN)
		cls.teacher = make_person("ca.teacher@codelab.test", cls.A, inst.TEACHER)
		cls.free = make_person("ca.free@codelab.test", cls.A, inst.STUDENT)
		cls.some = make_person("ca.some@codelab.test", cls.A, inst.STUDENT)
		cls.other = make_person("ca.other@codelab.test", cls.B, inst.STUDENT)

	def membership(self, user, institute=None):
		return frappe.db.get_value("Lab Institute Membership", {"user": user, "institute": institute or self.A, "role_in_institute": inst.STUDENT})

	def give(self, user, courses):
		call(self.admin, api.set_membership_courses, json.dumps([self.membership(user)]), json.dumps(courses))

	def slugs(self, user):
		return {c["slug"] for c in call(user, api.get_courses)}

	def test_without_a_list_a_student_sees_every_course(self):
		self.assertTrue({self.c1, self.c2} <= self.slugs(self.free))
		self.assertIsNone(inst.course_limit(self.free))

	def test_a_list_limits_the_courses_the_lessons_and_the_work(self):
		self.give(self.some, [self.c1])
		self.assertEqual(self.slugs(self.some) & {self.c1, self.c2}, {self.c1})
		self.assertEqual({row["id"] for row in call(self.some, api.list_lessons)} & {self.l1, self.l2}, {self.l1})
		self.assertEqual(call(self.some, api.get_lesson, self.l1)["id"], self.l1)
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.some, api.get_lesson, self.l2)
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.some, api.get_course, self.c2)
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.some, api.save_attempt, self.l2, "task0", "print(1)", 1, 1)
		self.assertTrue({self.c1, self.c2} <= self.slugs(self.free))  # others are untouched

	def test_an_empty_list_gives_every_course_back(self):
		self.give(self.some, [self.c1])
		self.give(self.some, [])
		self.assertTrue({self.c1, self.c2} <= self.slugs(self.some))

	def test_teachers_and_admins_are_never_limited_and_a_person_who_is_also_a_teacher_is_not_either(self):
		self.give(self.some, [self.c1])
		self.assertIsNone(inst.course_limit(self.teacher))
		self.assertIsNone(inst.course_limit(self.admin))
		inst.add_membership(self.some, self.A, inst.TEACHER)
		self.assertIsNone(inst.course_limit(self.some))

	def test_only_students_of_this_institute_and_published_courses_can_be_set(self):
		with self.assertRaises(frappe.ValidationError):
			call(self.admin, api.set_membership_courses, json.dumps([self.membership(self.some)]), json.dumps(["no-such-course"]))
		teacher_membership = frappe.db.get_value("Lab Institute Membership", {"user": self.teacher, "institute": self.A, "role_in_institute": inst.TEACHER})
		with self.assertRaises(frappe.ValidationError):
			call(self.admin, api.set_membership_courses, json.dumps([teacher_membership]), json.dumps([self.c1]))
		with self.assertRaises(frappe.DoesNotExistError):
			call(self.admin, api.set_membership_courses, json.dumps([self.membership(self.other, self.B)]), json.dumps([self.c1]))
		with self.assertRaises(frappe.PermissionError):
			call(self.some, api.set_membership_courses, json.dumps([self.membership(self.some)]), json.dumps([self.c1]))

	def test_the_people_list_carries_each_students_courses_and_there_is_a_list_of_choices(self):
		self.give(self.some, [self.c1, self.c2])
		rows = {r["user"]: r for r in call(self.admin, api.list_memberships, role=inst.STUDENT)}
		self.assertEqual(rows[self.some]["courses"], [self.c1, self.c2])
		self.assertEqual(rows[self.free]["courses"], [])
		choices = {c["slug"] for c in call(self.admin, api.list_course_choices)}
		self.assertTrue({self.c1, self.c2} <= choices)

	def test_suggestions_come_from_the_own_institute_only_for_an_institute_admin(self):
		found = call(self.admin, api.search_users, "ca.")
		self.assertTrue(found)
		self.assertTrue(any(r["full_name"] for r in found))
		self.assertFalse(any("ca.other" in (r["user"] + r["username"]) for r in found))  # a student of another school is never suggested
		self.assertEqual(call(self.admin, api.search_users, "c"), [])  # at least two letters
