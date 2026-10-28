"""Class heatmap API: aggregation from real rows, and who may see it."""

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.exceptions import InvalidAttempt
from codelab.institutes import handle_for
from codelab.tests.utils import (
	as_user,
	make_class,
	make_course,
	make_lesson,
	make_student,
	make_teacher,
	prepare,
)


def attempt(student, lesson, task, passed, when, seconds=30, hints=0):
	return frappe.get_doc(
		{
			"doctype": "Lab Task Attempt", "student": student, "lesson": lesson, "task_id": task, "code": f"print({when!r})",
			"tests_passed": 2 if passed else 1, "tests_total": 2, "time_spent_seconds": seconds, "hints_used": hints, "attempted_on": when,
		}
	).insert(ignore_permissions=True)


def progress(student, lesson, task, attempts, passed, first_passed=None, seconds=0, hints=0):
	frappe.get_doc(
		{
			"doctype": "Lab Task Progress", "student": student, "lesson": lesson, "task_id": task, "attempts": attempts,
			"status": "Completed" if passed else "In progress", "first_passed_on": first_passed, "time_spent_seconds": seconds, "hints_used": hints,
		}
	).insert(ignore_permissions=True)


class TestHeatmap(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		make_course("hm-course")
		make_lesson("hm-lesson", task_count=2, course="hm-course")
		cls.t1, cls.t2 = make_teacher("hm.t1@codelab.test"), make_teacher("hm.t2@codelab.test")
		cls.s1, cls.s2, cls.s3 = (make_student(f"hm.s{i}@codelab.test") for i in (1, 2, 3))
		cls.s4 = make_student("hm.s4@codelab.test")
		cls.class1 = make_class("Hm class", cls.t1, [cls.s1, cls.s2, cls.s3])
		cls.class2 = make_class("Hm other", cls.t2, [cls.s4])
		# s1: first-try pass on task1, 6 failed attempts on task2 (stuck)
		attempt(cls.s1, "hm-lesson", "task1", True, "2026-10-01 09:00:00")
		progress(cls.s1, "hm-lesson", "task1", 1, True, "2026-10-01 09:00:00", 60)
		for i in range(6):
			attempt(cls.s1, "hm-lesson", "task2", False, f"2026-10-01 09:1{i}:00")
		progress(cls.s1, "hm-lesson", "task2", 6, False, None, 300, 2)
		# s2: passes task1 on the third attempt
		for i, ok in enumerate([False, False, True]):
			attempt(cls.s2, "hm-lesson", "task1", ok, f"2026-10-02 10:0{i}:00")
		progress(cls.s2, "hm-lesson", "task1", 3, True, "2026-10-02 10:02:00", 200)
		# s4 (another class) must never show up
		attempt(cls.s4, "hm-lesson", "task1", True, "2026-10-03 10:00:00")
		progress(cls.s4, "hm-lesson", "task1", 1, True, "2026-10-03 10:00:00", 10)

	def heatmap(self, **kw):
		with as_user(self.t1):
			return api.get_class_heatmap(self.class1, "hm-course", **kw)

	def test_cells_summary_and_ordering(self):
		out = self.heatmap()
		self.assertEqual([t["task_id"] for t in out["tasks"]], ["task1", "task2"])
		by = {s["user"]: [c[0] for c in s["cells"]] for s in out["students"]}
		self.assertEqual(by[handle_for(self.s1)], ["passed_first", "stuck"])
		self.assertEqual(by[handle_for(self.s2)], ["passed_later", "not_started"])
		self.assertEqual(by[handle_for(self.s3)], ["not_started", "not_started"])
		self.assertNotIn(handle_for(self.s4), by)
		s1 = next(s for s in out["students"] if s["user"] == handle_for(self.s1))
		self.assertEqual(s1["cells"][1][1:], [6, 300, 2])
		self.assertEqual(out["summary"]["most_missed_task"]["task_id"], "task2")
		self.assertEqual([x["user"] for x in out["summary"]["students_needing_help"]], [handle_for(self.s1)])
		self.assertEqual(out["summary"]["class_completion_percent"], round(100 * 2 / 6))
		self.assertEqual(out["thresholds"], {"stuck_attempts": 5, "stuck_time_multiple": 3.0})

	def test_thresholds_change_the_states(self):
		out = self.heatmap(stuck_attempts=7)
		self.assertEqual(next(s for s in out["students"] if s["user"] == handle_for(self.s1))["cells"][1][0], "attempted")
		with self.assertRaises(InvalidAttempt):
			self.heatmap(stuck_attempts=1)

	def test_defaults_to_the_first_course_and_rejects_unknown_ones(self):
		with as_user(self.t1):
			self.assertTrue(api.get_class_heatmap(self.class1)["course"])
			with self.assertRaises(frappe.DoesNotExistError):
				api.get_class_heatmap(self.class1, "no-such-course")

	def test_cell_detail_has_attempts_time_hints_and_latest_code(self):
		with as_user(self.t1):
			cell = api.get_heatmap_cell(self.class1, self.s1, "hm-lesson", "task2")
		self.assertEqual(len(cell["attempts"]), 6)
		self.assertEqual((cell["time_spent_seconds"], cell["hints_used"], cell["status"]), (300, 2, "In progress"))
		self.assertIn("2026-10-01 09:15:00", cell["latest_code"])
		self.assertNotIn("SOLUTION", str(cell))

	def test_only_the_classes_teacher_may_see_it(self):
		for call in (
			lambda: api.get_class_heatmap(self.class1),
			lambda: api.get_heatmap_cell(self.class1, self.s1, "hm-lesson", "task1"),
		):
			with as_user(self.t2), self.assertRaises(frappe.DoesNotExistError):
				call()
			with as_user(self.s1), self.assertRaises(frappe.PermissionError):
				call()
			with as_user("Guest"), self.assertRaises(frappe.AuthenticationError):
				call()
		with as_user(self.t1), self.assertRaises(frappe.DoesNotExistError):
			api.get_heatmap_cell(self.class1, self.s4, "hm-lesson", "task1")  # not in this class
		with as_user("Administrator"):
			self.assertEqual(api.get_class_heatmap(self.class1)["class"]["name"], self.class1)

	def test_one_aggregated_call_is_a_handful_of_queries_even_for_a_big_class(self):
		students = [make_student(f"hm.big{i}@codelab.test") for i in range(40)]
		big = make_class("Hm big", self.t1, students)
		make_lesson("hm-big", task_count=60, course="hm-course")
		before = frappe.db.sql("show session status like 'Questions'")[0][1]
		with as_user(self.t1):
			out = api.get_class_heatmap(big, "hm-course")
		used = int(frappe.db.sql("show session status like 'Questions'")[0][1]) - int(before)
		self.assertEqual(len(out["students"]), 40)
		self.assertGreaterEqual(len(out["tasks"]), 60)
		self.assertLess(used, 60, f"{used} queries")
