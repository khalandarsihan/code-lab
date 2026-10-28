"""Timed tests, teacher side: building and publishing, results, overrides, release, export, permissions."""

import csv
import io
import json
import time
from datetime import timedelta

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import now_datetime

from codelab import api
from codelab.assess import service
from codelab.exceptions import InvalidAttempt
from codelab.institutes import handle_for
from codelab.tests.utils import (
	as_user,
	item_names,
	make_class,
	make_lesson,
	make_student,
	make_teacher,
	make_test,
	prepare,
	reset_save_rate_limit,
)


def payload(class_names, **extra):
	now = now_datetime()
	data = {
		"title": "Loops quiz",
		"instructions": "Answer everything.",
		"start_datetime": str(now - timedelta(minutes=5)),
		"end_datetime": str(now + timedelta(hours=1)),
		"duration_minutes": 20,
		"results_release": "Manual",
		"pass_percentage": 50,
		"classes": list(class_names),
		"items": [
			{"item_type": "Multiple choice", "marks": 1, "question": "2 + 2?", "options": ["3", "4"], "correct_option": 1},
			{"item_type": "Code task", "marks": 4, "lesson": "tt-lesson", "task_id": "task2"},
		],
	}
	data.update(extra)
	return data


class TeacherCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		make_lesson("tt-lesson")
		make_lesson("assess-lesson")
		cls.t1 = make_teacher("tt.t1@codelab.test")
		cls.t2 = make_teacher("tt.t2@codelab.test")
		cls.s1 = make_student("tt.s1@codelab.test")
		cls.s2 = make_student("tt.s2@codelab.test")
		cls.s3 = make_student("tt.s3@codelab.test")
		cls.class1 = make_class("Tt class 1", cls.t1, [cls.s1, cls.s2])
		cls.class2 = make_class("Tt class 2", cls.t2, [cls.s3])

	def setUp(self):
		reset_save_rate_limit()
		self.test = make_test(self.t1, [self.class1])
		self.ids = item_names(self.test)

	def take(self, student, mcq="1", code="print('x')", test=None, submit=True):
		test = test or self.test
		ids = item_names(test)
		with as_user(student):
			attempt = api.start_test(test.name)["attempt"]
			if mcq:
				api.save_answer(attempt, ids[1], mcq)
			if code:
				api.save_answer(attempt, ids[2], code)
			if submit:
				api.submit_test(attempt)
		return attempt

	def code_answer(self, attempt):
		return next(a.name for a in service.answers_of(attempt) if a.item == self.ids[2])


class TestBuilding(TeacherCase):
	def test_create_update_publish(self):
		with as_user(self.t1):
			created = api.create_test(json.dumps(payload([self.class1])))
			self.assertEqual(created["status"], "Draft")
			self.assertEqual(created["total_marks"], 5)
			self.assertEqual(created["teacher"], self.t1)
			self.assertEqual([i["item_type"] for i in created["items"]], ["Multiple choice", "Code task"])
			# the teacher sees the solution and the correct answer
			self.assertEqual(created["items"][1]["solution"], "SOLUTION-task2")
			self.assertEqual(created["items"][0]["correct_option"], 1)

			updated = api.update_test(created["id"], {"title": "Renamed", "duration_minutes": 25})
			self.assertEqual((updated["title"], updated["duration_minutes"]), ("Renamed", 25))

			published = api.publish_test(created["id"])
		self.assertEqual(published["status"], "Open")
		with as_user(self.s1):
			self.assertIn(created["id"], [t["id"] for t in api.get_upcoming_tests()["tests"]])

	def test_a_draft_may_be_incomplete_but_publishing_needs_items_and_classes(self):
		with as_user(self.t1):
			draft = api.create_test(payload([], items=[]))
			with self.assertRaises(frappe.ValidationError):
				api.publish_test(draft["id"])
			api.update_test(draft["id"], {"classes": [self.class1]})
			with self.assertRaises(frappe.ValidationError):
				api.publish_test(draft["id"])

	def test_cannot_publish_a_test_that_has_already_ended(self):
		past = payload([self.class1], start_datetime=str(now_datetime() - timedelta(hours=3)), end_datetime=str(now_datetime() - timedelta(hours=1)))
		with as_user(self.t1):
			draft = api.create_test(past)
			with self.assertRaises(InvalidAttempt):
				api.publish_test(draft["id"])

	def test_validation(self):
		bad = [
			{"end_datetime": str(now_datetime() - timedelta(days=1))},
			{"duration_minutes": 0},
			{"duration_minutes": 100000},
			{"pass_percentage": 150},
			{"results_release": "Whenever"},
			{"title": "  "},
			{"classes": [self.class2]},  # someone else's class
			{"items": [{"item_type": "Multiple choice", "marks": 1, "question": "q", "options": ["only one"], "correct_option": 0}]},
			{"items": [{"item_type": "Multiple choice", "marks": 1, "question": "q", "options": ["a", "b"], "correct_option": 5}]},
			{"items": [{"item_type": "Multiple choice", "marks": 1, "question": "", "options": ["a", "b"], "correct_option": 0}]},
			{"items": [{"item_type": "Code task", "marks": 1, "lesson": "tt-lesson", "task_id": "nope"}]},
			{"items": [{"item_type": "Code task", "marks": 0, "lesson": "tt-lesson", "task_id": "task1"}]},
			{"items": [{"item_type": "Code task", "marks": 1, "lesson": "tt-lesson", "task_id": "task1"}] * 2},
			{"items": [{"item_type": "Essay", "marks": 1}]},
		]
		with as_user(self.t1):
			for change in bad:
				with self.assertRaises(frappe.ValidationError, msg=str(change)):
					api.create_test(payload([self.class1], **change))

	def test_duplicate_makes_a_draft_copy(self):
		with as_user(self.t1):
			copy = api.duplicate_test(self.test.name)
		self.assertEqual(copy["status"], "Draft")
		self.assertTrue(copy["title"].endswith("(copy)"))
		self.assertEqual(len(copy["items"]), 2)
		self.assertNotEqual(copy["id"], self.test.name)

	def test_duplicate_drops_classes_the_teacher_does_not_teach(self):
		admin_test = make_test(self.t2, [self.class2], title="Other")
		with as_user("Administrator"):
			copy = api.duplicate_test(admin_test.name)
		self.assertEqual([c["name"] for c in copy["classes"]], [self.class2])

	def test_items_are_locked_after_a_student_starts(self):
		self.take(self.s1, submit=False)
		with as_user(self.t1):
			api.update_test(self.test.name, {"title": "Still renamable", "end_datetime": str(now_datetime() + timedelta(hours=2))})
			for change in (
				{"items": [{"item_type": "Multiple choice", "marks": 9, "question": "x", "options": ["a", "b"], "correct_option": 0}]},
				{"duration_minutes": 5},
			):
				with self.assertRaises(frappe.ValidationError):
					api.update_test(self.test.name, change)
			with self.assertRaises(frappe.ValidationError):
				api.unpublish_test(self.test.name)
			with self.assertRaises(InvalidAttempt):
				api.delete_test(self.test.name)

	def test_unchanged_items_can_be_saved_again_after_attempts(self):
		self.take(self.s1, submit=False)
		with as_user(self.t1):
			detail = api.get_test(self.test.name)
			same = [
				{k: v for k, v in i.items() if k in ("item_type", "marks", "lesson", "task_id", "question", "options", "correct_option", "explanation")}
				for i in detail["items"]
			]
			api.update_test(self.test.name, {"items": same})

	def test_delete_only_a_draft(self):
		with as_user(self.t1):
			draft = api.create_test(payload([self.class1]))
			self.assertEqual(api.delete_test(draft["id"])["deleted"], draft["id"])
			with self.assertRaises(InvalidAttempt):
				api.delete_test(self.test.name)  # published

	def test_close_ends_the_window_and_submits_running_attempts(self):
		attempt = self.take(self.s1, submit=False)
		with as_user(self.t1):
			closed = api.close_test(self.test.name)
		self.assertEqual(closed["status"], "Closed")
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", attempt, "auto_submitted"), 1)
		self.assertNotEqual(frappe.db.get_value("Lab Test Attempt", attempt, "status"), "In progress")
		with as_user(self.s2), self.assertRaises(frappe.ValidationError):
			api.start_test(self.test.name)
		with as_user(self.t1), self.assertRaises(InvalidAttempt):
			api.close_test(self.test.name)  # already closed

	def test_list_tests_with_counts_and_filters(self):
		self.take(self.s1)
		other = make_test(self.t1, [self.class1], published=0, title="A draft")
		with as_user(self.t1):
			everything = {t["id"]: t for t in api.list_tests()}
			self.assertEqual(everything[self.test.name]["counts"]["submitted"], 1)
			self.assertEqual(everything[self.test.name]["classes"][0]["title"], "Tt class 1")
			self.assertEqual(everything[other.name]["status"], "Draft")
			self.assertIn(other.name, [t["id"] for t in api.list_tests(status="Draft")])
			self.assertNotIn(other.name, [t["id"] for t in api.list_tests(status="Open")])
			self.assertIn(self.test.name, [t["id"] for t in api.list_tests(class_name=self.class1)])
			self.assertEqual(api.list_tests(class_name=self.class2), [])


class TestPermissions(TeacherCase):
	def test_students_cannot_use_teacher_methods(self):
		calls = [
			lambda: api.create_test(payload([self.class1])),
			lambda: api.list_tests(),
			lambda: api.get_test(self.test.name),
			lambda: api.get_test_results(self.test.name),
			lambda: api.publish_test(self.test.name),
			lambda: api.release_results(self.test.name),
			lambda: api.export_results_csv(self.test.name),
		]
		for call in calls:
			with as_user(self.s1), self.assertRaises(frappe.PermissionError):
				call()

	def test_guests_are_refused(self):
		with as_user("Guest"), self.assertRaises(frappe.AuthenticationError):
			api.list_tests()

	def test_another_teacher_gets_404_for_my_test_and_attempts(self):
		attempt = self.take(self.s1)
		answer = self.code_answer(attempt)
		calls = [
			lambda: api.get_test(self.test.name),
			lambda: api.update_test(self.test.name, {"title": "mine now"}),
			lambda: api.publish_test(self.test.name),
			lambda: api.unpublish_test(self.test.name),
			lambda: api.duplicate_test(self.test.name),
			lambda: api.close_test(self.test.name),
			lambda: api.delete_test(self.test.name),
			lambda: api.get_test_results(self.test.name),
			lambda: api.get_attempt_detail(attempt),
			lambda: api.override_score(answer, 1, "no"),
			lambda: api.set_attempt_comment(attempt, "no"),
			lambda: api.release_results(self.test.name),
			lambda: api.export_results_csv(self.test.name),
		]
		for call in calls:
			with as_user(self.t2), self.assertRaises(frappe.DoesNotExistError):
				call()
		self.assertEqual(frappe.db.get_value("Lab Test", self.test.name, "title"), "Unit test")
		with as_user(self.t2):
			self.assertNotIn(self.test.name, [t["id"] for t in api.list_tests()])

	def test_a_teacher_cannot_assign_a_class_they_do_not_teach(self):
		with as_user(self.t1), self.assertRaises(frappe.ValidationError):
			api.update_test(self.test.name, {"classes": [self.class1, self.class2]})

	def test_admin_reaches_everything(self):
		attempt = self.take(self.s1)
		with as_user("Administrator"):
			self.assertEqual(api.get_test(self.test.name)["id"], self.test.name)
			self.assertEqual(api.get_attempt_detail(attempt)["student"], handle_for(self.s1))
			self.assertIn(self.test.name, [t["id"] for t in api.list_tests()])

	def test_doctype_layer_hides_tests_and_attempts_from_students_and_other_teachers(self):
		attempt = self.take(self.s1)
		for doctype, name in (("Lab Test", self.test.name), ("Lab Test Attempt", attempt)):
			with as_user(self.s1):
				self.assertFalse(frappe.has_permission(doctype, "read", name))
				with self.assertRaises(frappe.PermissionError):
					frappe.get_list(doctype, pluck="name")
			with as_user(self.t2):
				self.assertFalse(frappe.has_permission(doctype, "read", name))
				self.assertNotIn(name, frappe.get_list(doctype, pluck="name"))
			with as_user(self.t1):
				self.assertTrue(frappe.has_permission(doctype, "read", name))
				self.assertIn(name, frappe.get_list(doctype, pluck="name"))
				self.assertFalse(frappe.has_permission(doctype, "write", name))


class TestResultsAndMarking(TeacherCase):
	def test_results_list_every_assigned_student(self):
		a1 = self.take(self.s1, code="")  # nothing for the marker
		with as_user(self.t1):
			results = api.get_test_results(self.test.name)
		rows = {r["student"]: r for r in results["students"]}
		self.assertEqual(set(rows), {handle_for(self.s1), handle_for(self.s2)})  # a teacher sees usernames, not emails
		self.assertEqual(rows[handle_for(self.s1)]["attempt"], a1)
		self.assertEqual(rows[handle_for(self.s1)]["total_score"], 2)
		self.assertEqual(rows[handle_for(self.s1)]["status"], "Marked")
		self.assertEqual(rows[handle_for(self.s2)]["status"], "Not started")
		self.assertEqual(results["summary"]["assigned"], 2)
		self.assertEqual(results["summary"]["started"], 1)
		self.assertEqual(results["summary"]["marked"], 1)
		self.assertEqual(results["summary"]["average"], 40.0)

	def test_students_who_never_started_are_missed_when_the_test_closed(self):
		with as_user(self.t1):
			api.close_test(self.test.name)
			rows = {r["student"]: r for r in api.get_test_results(self.test.name)["students"]}
		self.assertEqual(rows[handle_for(self.s2)]["status"], "Missed")

	def test_attempt_detail_has_answers_marking_details_and_solutions_for_the_teacher(self):
		attempt = self.take(self.s1, mcq="0")
		with as_user(self.t1):
			detail = api.get_attempt_detail(attempt)
		self.assertEqual(detail["full_name"], "tt.s1")
		mcq, code = detail["answers"]
		self.assertEqual((mcq["answer"], mcq["correct_option"], mcq["final_score"]), ("0", 1, 0))
		self.assertEqual((code["answer"], code["solution"], code["final_score"]), ("print('x')", "SOLUTION-task1", None))

	def test_override_score_wins_updates_totals_and_keeps_an_audit_trail(self):
		attempt = self.take(self.s1)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", attempt, "status"), "Marking")
		answer = self.code_answer(attempt)
		with as_user(self.t1):
			first = api.override_score(answer, 2, "Half right")
			self.assertEqual((first["total_score"], first["status"]), (4, "Marked"))
			second = api.override_score(answer, "3", "Better on reading")
			self.assertEqual(second["total_score"], 5)
			detail = api.get_attempt_detail(attempt)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", attempt, "percentage"), 100)
		changes = detail["score_changes"]
		self.assertEqual([(c["old_score"], c["new_score"], c["changed_by"]) for c in changes], [(0, 2, self.t1), (2, 3, self.t1)])
		self.assertTrue(all(c["changed_on"] for c in changes))
		code = detail["answers"][1]
		self.assertTrue(code["overridden"])
		self.assertEqual((code["teacher_comment"], code["marked_by"]), ("Better on reading", self.t1))

	def test_override_bounds(self):
		attempt = self.take(self.s1)
		answer = self.code_answer(attempt)
		with as_user(self.t1):
			for bad in (-1, 3.01, 1000, "abc", None, True, float("nan"), "", [1]):
				with self.assertRaises(InvalidAttempt, msg=str(bad)):
					api.override_score(answer, bad, "x")
			for good in (0, 3, 1.5):
				api.override_score(answer, good, "ok")
		self.assertEqual(frappe.db.count("Lab Test Score Change", {"parent": attempt}), 3)

	def test_override_needs_a_finished_attempt(self):
		attempt = self.take(self.s1, submit=False)
		with as_user(self.s1):
			api.save_answer(attempt, self.ids[2], "print(1)")
		name = next(a.name for a in service.answers_of(attempt) if a.item == self.ids[2])
		with as_user(self.t1), self.assertRaises(InvalidAttempt):
			api.override_score(name, 1, "too early")

	def test_override_with_garbage_ids(self):
		with as_user(self.t1):
			for bad in ("", "nope", "x' or 1=1", None, 5):
				with self.assertRaises((frappe.DoesNotExistError, InvalidAttempt)):
					api.override_score(bad, 1, "x")

	def test_an_override_survives_automatic_marking(self):
		attempt = self.take(self.s1)
		answer = self.code_answer(attempt)
		with as_user(self.t1):
			api.override_score(answer, 1, "mine")
		service.set_auto_result(answer, 3.0, {"tests_passed": 2, "tests_total": 2, "tests": []})
		row = frappe.db.get_value("Lab Test Answer", answer, ["auto_score", "final_score", "overridden"], as_dict=True)
		self.assertEqual((row.auto_score, row.final_score, row.overridden), (3.0, 1.0, 1))

	def test_attempt_comment(self):
		attempt = self.take(self.s1)
		with as_user(self.t1):
			api.set_attempt_comment(attempt, "Well done overall")
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", attempt, "teacher_comment"), "Well done overall")


class TestReleaseAndExport(TeacherCase):
	def test_release_one_student_or_everyone(self):
		a1 = self.take(self.s1)
		a2 = self.take(self.s2)
		manual = make_test(self.t1, [self.class1], release="Manual", title="Manual one")
		m1 = self.take(self.s1, test=manual)
		m2 = self.take(self.s2, test=manual)
		with as_user(self.t1):
			self.assertEqual(api.release_results(manual.name, m1)["released"], 1)
			self.assertEqual(frappe.db.get_value("Lab Test Attempt", m1, "released"), 1)
			self.assertEqual(frappe.db.get_value("Lab Test Attempt", m2, "released"), 0)
			self.assertEqual(api.release_results(manual.name)["released"], 2)
			# an attempt of another test cannot be released through this one
			with self.assertRaises(frappe.DoesNotExistError):
				api.release_results(manual.name, a1)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", a2, "released"), 0)

	def test_running_attempts_are_not_released(self):
		running = self.take(self.s1, submit=False)
		with as_user(self.t1):
			self.assertEqual(api.release_results(self.test.name)["released"], 0)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", running, "released"), 0)

	def test_csv_export(self):
		self.take(self.s1, code="")
		frappe.db.set_value("User", self.s2, "first_name", "=HYPERLINK(\"http://evil\")")
		frappe.clear_cache(user=self.s2)
		with as_user(self.t1):
			exported = api.export_results_csv(self.test.name)
		self.assertTrue(exported["filename"].endswith(".csv"))
		rows = list(csv.reader(io.StringIO(exported["content"])))
		self.assertEqual(rows[0][:6], ["Student", "Username", "Status", "Score", "Out of", "Percentage"])
		by_email = {r[1]: r for r in rows[1:]}
		self.assertEqual(by_email[handle_for(self.s1)][2:6], ["Marked", "2.0", "5.0", "40.0"])
		self.assertEqual(by_email[handle_for(self.s2)][2], "Not started")
		for row in rows[1:]:
			self.assertFalse(row[0].startswith("="))


class TestAuditTrailDoctypeIsReadOnlyForTeachers(TeacherCase):
	def test_score_changes_are_not_editable_through_the_desk(self):
		meta = frappe.get_meta("Lab Test Score Change")
		self.assertTrue(all(f.read_only for f in meta.fields))


class TestBuilderHelpers(TeacherCase):
	def test_preview_is_the_student_view_without_answers_and_stores_nothing(self):
		before = frappe.db.count("Lab Test Attempt")
		with as_user(self.t1):
			preview = api.preview_test(self.test.name)
		text = json.dumps(preview)
		for secret in ("correct_option", "explanation", "SOLUTION-"):
			self.assertNotIn(secret, text)
		self.assertEqual([i["type"] for i in preview["items"]], ["mcq", "code"])
		self.assertEqual(frappe.db.count("Lab Test Attempt"), before)
		with as_user(self.t2), self.assertRaises(frappe.DoesNotExistError):
			api.preview_test(self.test.name)
		with as_user(self.s1), self.assertRaises(frappe.PermissionError):
			api.preview_test(self.test.name)

	def test_browse_course_tasks_shows_instruction_and_solution_to_teachers_only(self):
		make_lesson("browse-lesson", task_count=2)
		with as_user(self.t1):
			courses = api.browse_course_tasks()
		lessons = {lesson["id"]: lesson for c in courses for lesson in c["lessons"]}
		task = lessons["browse-lesson"]["tasks"][0]
		self.assertEqual((task["task_id"], task["solution"], task["instruction"]), ("task1", "SOLUTION-task1", "Do thing 1"))
		with as_user(self.s1), self.assertRaises(frappe.PermissionError):
			api.browse_course_tasks()

	def test_times_may_be_sent_as_epoch_milliseconds(self):
		now_ms = int(time.time() * 1000)
		with as_user(self.t1):
			created = api.create_test(payload([self.class1], start_ms=now_ms - 600_000, end_ms=now_ms + 3_600_000))
			self.assertEqual(created["start_ms"], now_ms - 600_000)
			self.assertEqual(api.publish_test(created["id"])["status"], "Open")
			with self.assertRaises(InvalidAttempt):
				api.update_test(created["id"], {"start_ms": "soon"})
