"""The two Job 6 courses (Robotics and Society, Smart Systems and Automation) and the task types automation and trace_table: import
(idempotent, existing progress untouched), what students are sent (never hidden scenarios, thresholds or solutions), server-side
checking and timed tests, and storage compatibility.

Needs a Frappe site like the other tests (bench --site <site> run-tests --app codelab --module codelab.tests.test_smart_systems).
The last class talks to the REAL marker and is skipped unless CODELAB_TEST_MARKER_URL and CODELAB_TEST_MARKER_SECRET are set.
"""

import json
import os
import unittest
from pathlib import Path
from unittest import mock

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.assess import marking, service, teacher
from codelab.exceptions import CheckerUnavailable
from codelab.importer import import_lessons
from codelab.tests.test_activities import marker_says
from codelab.tests.utils import (
	as_user,
	item_names,
	make_activity_lesson,
	make_class,
	make_student,
	make_teacher,
	make_test,
	prepare,
	reset_save_rate_limit,
)

LESSONS = Path(frappe.get_app_path("codelab")).parent / "frontend" / "src" / "lessons"


def lesson_file(lesson_id):
	return json.loads((LESSONS / f"{lesson_id}.json").read_text(encoding="utf-8"))


def task_of(lesson_id, task_id):
	"""A task of a real lesson file, in the shape make_activity_lesson takes."""
	task = next(t for t in lesson_file(lesson_id)["tasks"] if t["id"] == task_id)
	return {"task_id": task["id"], "task_type": task["type"], "spec": task["spec"], "solution": task["solution"]}


GREEN = task_of("sm-05-smart-greenhouse", "greenhouse-full")  # an automation task with three hidden scenarios
IRRIGATION = task_of("sm-06-mini-projects", "smart-irrigation")  # a hidden scenario that loosens a threshold
TRACE = task_of("sm-02-algorithms-and-flowcharts", "trace-loop")
CHART = task_of("sm-02-algorithms-and-flowcharts", "complete-the-chart")  # a fill-in task over a flowchart


class SmartCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.t1 = make_teacher("ss.t1@codelab.test")
		cls.students = [make_student(f"ss.s{i}@codelab.test") for i in range(1, 4)]
		cls.s1, cls.s2, cls.s3 = cls.students
		cls.class1 = make_class("Ss class", cls.t1, cls.students)

	def setUp(self):
		reset_save_rate_limit()
		make_activity_lesson("ss-lesson", tasks=[GREEN, IRRIGATION, TRACE, CHART])

	def configured(self):
		return mock.patch.dict(frappe.local.conf, {"codelab_marker_url": "http://marker.invalid", "codelab_marker_secret": "s" * 24})


class TestTheCourses(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.teacher = make_teacher("ss.courses.t1@codelab.test")
		import_lessons(str(LESSONS))

	def test_both_courses_have_the_right_category_band_lessons_and_arabic_titles(self):
		society = frappe.get_doc("Lab Course", "robotics-society")
		smart = frappe.get_doc("Lab Course", "smart-systems")
		self.assertEqual((society.category, society.grade_band), ("Robotics", "Grades 6-12"))
		self.assertEqual((smart.category, smart.grade_band), ("Robotics", "Grades 9-11"))
		for slug, lessons in (("robotics-society", 5), ("smart-systems", 6)):
			names = frappe.get_all("Lab Lesson", filters={"course": slug}, pluck="name", order_by="sequence_in_course asc")
			self.assertEqual(len(names), lessons, slug)
			for lesson in names:
				self.assertTrue(json.loads(frappe.db.get_value("Lab Lesson", lesson, "translations"))["ar"]["title"], lesson)
				count = frappe.db.count("Lab Task", {"parent": lesson})
				self.assertTrue(3 <= count <= 6, f"{lesson} has {count} tasks")
		self.assertTrue(json.loads(society.translations)["ar"]["title"])
		self.assertTrue(json.loads(smart.translations)["ar"]["title"])

	def test_the_society_course_is_flagged_for_teacher_review_and_the_safety_lesson_has_its_note(self):
		flagged = frappe.get_all("Lab Lesson", filters={"course": "robotics-society", "teacher_review_recommended": 1}, pluck="name")
		self.assertEqual(len(flagged), 5)
		note = frappe.db.get_value("Lab Lesson", "rs-02-safe-robots", "support_note")
		self.assertIn("teacher", note)
		self.assertIn("low-voltage", note)

	def test_the_new_task_types_are_stored_with_their_spec_and_canonical_answer(self):
		types = set(frappe.get_all("Lab Task", filters={"parent": "sm-05-smart-greenhouse"}, pluck="task_type"))
		self.assertIn("automation", types)
		self.assertIn("trace_table", set(frappe.get_all("Lab Task", filters={"parent": "sm-02-algorithms-and-flowcharts"}, pluck="task_type")))
		row = frappe.db.get_value("Lab Task", {"parent": "sm-05-smart-greenhouse", "task_id": "greenhouse-full"}, ["task_type", "spec", "solution", "tests"], as_dict=True)
		self.assertEqual(row.task_type, "automation")
		self.assertEqual(len(json.loads(row.spec)["hiddenScenarios"]), 3)  # kept on the server
		self.assertEqual(json.loads(row.solution)["mode"], "text")
		self.assertEqual(json.loads(row.tests), [])
		trace = frappe.db.get_value("Lab Task", {"parent": "sm-02-algorithms-and-flowcharts", "task_id": "trace-loop"}, ["spec", "solution"], as_dict=True)
		self.assertIn("program", json.loads(trace.spec))
		self.assertIn("cells", json.loads(trace.solution))

	def test_the_test_builder_course_picker_lists_both_courses(self):
		with as_user(self.teacher):
			courses = {c["slug"]: c for c in teacher.browse_course_tasks()}
		self.assertEqual(len(courses["robotics-society"]["lessons"]), 5)
		self.assertEqual(len(courses["smart-systems"]["lessons"]), 6)
		kinds = {t["task_type"] for lesson in courses["smart-systems"]["lessons"] for t in lesson["tasks"]}
		self.assertTrue({"automation", "trace_table"} <= kinds)

	def test_importing_again_changes_nothing(self):
		self.assertEqual(import_lessons(str(LESSONS))["updated"], [])
		self.assertEqual(frappe.db.count("Lab Course", {"slug": "smart-systems"}), 1)
		self.assertEqual(frappe.db.count("Lab Course", {"slug": "robotics-society"}), 1)

	def test_an_admin_edit_of_a_new_course_survives_a_second_import(self):
		frappe.db.set_value("Lab Course", "smart-systems", "description", "Changed by an admin")
		import_lessons(str(LESSONS))
		self.assertEqual(frappe.db.get_value("Lab Course", "smart-systems", "description"), "Changed by an admin")


class TestImportKeepsProgress(SmartCase):
	def test_importing_the_new_courses_does_not_touch_existing_attempts_and_progress(self):
		with as_user(self.s1):
			api.save_attempt("ss-lesson", "trace-loop", json.dumps(TRACE["solution"]), 1, 1)
		fields = ["name", "student", "lesson", "task_id", "modified"]
		attempts = frappe.get_all("Lab Task Attempt", fields=fields, order_by="name asc")
		progress = frappe.get_all("Lab Task Progress", fields=fields, order_by="name asc")
		self.assertTrue(attempts and progress)
		import_lessons(str(LESSONS))
		import_lessons(str(LESSONS))
		self.assertEqual(attempts, frappe.get_all("Lab Task Attempt", fields=fields, order_by="name asc"))
		self.assertEqual(progress, frappe.get_all("Lab Task Progress", fields=fields, order_by="name asc"))


class TestWhatStudentsAreSent(SmartCase):
	def test_students_never_get_hidden_scenarios_thresholds_or_solutions(self):
		with as_user(self.s1):
			lesson = api.get_lesson("ss-lesson")
			listing = json.dumps([api.list_lessons(), api.get_my_progress()])
		text = json.dumps(lesson)
		self.assertEqual([t["type"] for t in lesson["tasks"]], ["automation", "automation", "trace_table", "fillblanks"])
		self.assertEqual(lesson["tasks"][0]["spec"]["hiddenCount"], 3)
		self.assertNotIn("hiddenScenarios", text)
		for scenario in GREEN["spec"]["hiddenScenarios"] + IRRIGATION["spec"]["hiddenScenarios"]:
			self.assertNotIn(json.dumps(scenario), text)
		# the hidden scenario that loosens a threshold (380 litres) is not in what the student reads
		self.assertNotIn("380", json.dumps(lesson["tasks"][1]["spec"]))
		self.assertNotIn('"solution"', text)
		self.assertNotIn("< 35 and hour()", text)  # a line only the canonical solution has (the lamp rule)
		self.assertNotIn("hiddenScenarios", listing)

	def test_the_trace_table_page_gets_the_program_and_the_chart_gets_no_hidden_text(self):
		with as_user(self.s1):
			lesson = api.get_lesson("ss-lesson")
		trace = lesson["tasks"][2]["spec"]
		self.assertEqual(trace["program"], TRACE["spec"]["program"])
		self.assertNotIn("cells", json.dumps(lesson["tasks"][2]))
		chart = lesson["tasks"][3]["spec"]
		self.assertTrue(any("missing" in n for n in chart["figure"]["nodes"]))
		self.assertFalse(any("missing" in n and "text" in n for n in chart["figure"]["nodes"]))
		self.assertNotIn("Turn the fan on", json.dumps(chart["blanks"]))  # the accepted answers stay on the server

	def test_the_solution_is_only_given_after_an_attempt(self):
		with as_user(self.s1):
			for task_id, solution in (("greenhouse-full", GREEN["solution"]), ("trace-loop", TRACE["solution"])):
				with self.assertRaises(frappe.PermissionError):
					api.reveal_solution("ss-lesson", task_id)
				api.save_attempt("ss-lesson", task_id, json.dumps(solution), 0, 1)
				self.assertEqual(api.reveal_solution("ss-lesson", task_id)["solution"], solution)


class TestCheckTask(SmartCase):
	def test_the_marker_gets_the_hidden_scenarios_and_the_student_gets_feedback_only(self):
		answer = {"mode": "text", "text": "while True:\n    pass\n"}
		details = {"stage": "ran", "scenarios": [{"hidden": False, "passed": True, "end": "complete"}, {"hidden": True, "passed": False, "end": "complete"}], "goals": []}
		with self.configured(), mock.patch.object(marking, "call_marker", return_value=marker_says(False, 0.5, details)) as call, as_user(self.s1):
			out = api.check_task("ss-lesson", "greenhouse-full", json.dumps(answer))
		sent = call.call_args[0][0]
		self.assertEqual((sent["runtime"], sent["taskType"], sent["answer"]), ("task", "automation", answer))
		self.assertEqual(len(sent["spec"]["hiddenScenarios"]), 3)  # the marker needs them
		self.assertEqual(out["details"]["scenarios"][1], {"hidden": True, "passed": False, "end": "complete"})
		self.assertNotIn("hiddenScenarios", json.dumps(out))

	def test_trace_tables_are_checked_on_the_marker_with_the_program_alone(self):
		answer = {"cells": {"0.count": "0"}}
		with self.configured(), mock.patch.object(marking, "call_marker", return_value=marker_says(False, 0.1, {"cells": {"0.count": True}})) as call, as_user(self.s1):
			api.check_task("ss-lesson", "trace-loop", json.dumps(answer))
		sent = call.call_args[0][0]
		self.assertEqual(sent["taskType"], "trace_table")
		self.assertEqual(sent["spec"]["program"], TRACE["spec"]["program"])

	def test_without_a_marker_the_student_is_told_and_nothing_is_guessed(self):
		with as_user(self.s1), self.assertRaises(CheckerUnavailable):
			api.check_task("ss-lesson", "greenhouse-full", json.dumps(GREEN["solution"]))

	def test_the_answer_is_stored_as_json_in_the_existing_field(self):
		answer = {"mode": "text", "text": GREEN["solution"]["text"], "metrics": {"end": "complete", "blocks": 40, "switches": 12}}
		with as_user(self.s1):
			api.save_attempt("ss-lesson", "greenhouse-full", json.dumps(answer), 0, 1)
		row = frappe.get_all("Lab Task Attempt", filters={"student": self.s1, "lesson": "ss-lesson", "task_id": "greenhouse-full"}, fields=["code", "task_type"], order_by="creation desc", limit=1)[0]
		self.assertEqual(json.loads(row.code)["mode"], "text")
		cells = {"cells": {"0.count": "0", "1.total": "0"}}
		with as_user(self.s1):
			api.save_attempt("ss-lesson", "trace-loop", json.dumps(cells), 0, 1)
		row = frappe.get_all("Lab Task Attempt", filters={"student": self.s1, "lesson": "ss-lesson", "task_id": "trace-loop"}, fields=["code"], order_by="creation desc", limit=1)[0]
		self.assertEqual(json.loads(row.code), cells)


class TestInTimedTests(SmartCase):
	def make(self):
		items = [
			{"item_type": "Code task", "marks": 6, "lesson": "ss-lesson", "task_id": "greenhouse-full"},
			{"item_type": "Code task", "marks": 4, "lesson": "ss-lesson", "task_id": "trace-loop"},
		]
		self.test = make_test(self.t1, [self.class1], items=items)
		self.ids = item_names(self.test)

	def test_the_session_has_public_specs_only(self):
		self.make()
		with as_user(self.s1):
			api.start_test(self.test.name)
			session = api.get_test_session(self.test.name)
		text = json.dumps(session)
		self.assertEqual([i["task_type"] for i in session["items"]], ["automation", "trace_table"])
		for marker in ("hiddenScenarios", '"solution"'):
			self.assertNotIn(marker, text, marker)

	def test_the_marker_marks_both_with_the_full_spec_and_no_code_is_run(self):
		self.make()
		program = {"mode": "text", "text": GREEN["solution"]["text"]}
		table = TRACE["solution"]
		with as_user(self.s1):
			attempt = api.start_test(self.test.name)["attempt"]
			api.save_answer(attempt, self.ids[1], json.dumps(program))
			api.save_answer(attempt, self.ids[2], json.dumps(table))
			with mock.patch("frappe.enqueue"), self.configured():
				api.submit_test(attempt)
		with self.configured(), mock.patch.object(marking, "call_marker", side_effect=[marker_says(True), marker_says(False, 0.5)]) as call:
			marking.mark_attempt(attempt)
		jobs = [c[0][0] for c in call.call_args_list]
		self.assertEqual([j["taskType"] for j in jobs], ["automation", "trace_table"])
		self.assertEqual([j["runtime"] for j in jobs], ["task", "task"])
		self.assertEqual(len(jobs[0]["spec"]["hiddenScenarios"]), 3)
		self.assertEqual(jobs[0]["answer"], program)
		self.assertEqual(jobs[1]["answer"], table)
		scores = {a.item: a.final_score for a in service.answers_of(attempt)}
		self.assertEqual((scores[self.ids[1]], scores[self.ids[2]]), (6.0, 2.0))


URL = os.environ.get("CODELAB_TEST_MARKER_URL")
SECRET = os.environ.get("CODELAB_TEST_MARKER_SECRET")


@unittest.skipUnless(URL and SECRET, "no marker configured for the tests")
class TestAgainstTheRealMarker(SmartCase):
	def real(self):
		return mock.patch.dict(frappe.local.conf, {"codelab_marker_url": URL, "codelab_marker_secret": SECRET})

	def test_the_canonical_answers_pass_and_a_do_nothing_program_fails_on_the_real_marker(self):
		with self.real(), as_user(self.s1):
			good = api.check_task("ss-lesson", "greenhouse-full", json.dumps(GREEN["solution"]))
			bad = api.check_task("ss-lesson", "greenhouse-full", json.dumps({"mode": "text", "text": "while True:\n    pass\n"}))
			table = api.check_task("ss-lesson", "trace-loop", json.dumps(TRACE["solution"]))
		self.assertTrue(good["passed"])
		self.assertFalse(bad["passed"])
		self.assertTrue(table["passed"])
		for reply in (good, bad):
			self.assertNotIn("hiddenScenarios", json.dumps(reply))
		# the reply says that a hidden scenario failed or passed, never what it was
		self.assertEqual([s["hidden"] for s in bad["details"]["scenarios"]], [False, True, True, True])

	def test_an_endless_program_and_a_hostile_answer_are_failed_answers_not_errors(self):
		hostile = [{"mode": "text", "text": "def f():\n    f()\nf()\n"}, {"mode": "text", "text": "while True:\n    while True:\n        pass\n"}, {"mode": "blocks", "blocks": {"blocks": {"blocks": [7]}}}, "text", None]
		with self.real(), as_user(self.s1):
			for answer in hostile:
				out = api.check_task("ss-lesson", "greenhouse-full", json.dumps(answer))
				self.assertFalse(out["passed"])
