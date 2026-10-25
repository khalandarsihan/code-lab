"""The Robot Navigation course and the robot_nav task type: import, what students are sent, server-side checking, tests.

Needs a Frappe site like the other tests (bench --site <site> run-tests --app codelab --module codelab.tests.test_navigation).
"""

import json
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


def task_of(lesson_id, task_id):
	"""A task of a real lesson file, in the shape make_activity_lesson takes."""
	lesson = json.loads((LESSONS / f"{lesson_id}.json").read_text(encoding="utf-8"))
	task = next(t for t in lesson["tasks"] if t["id"] == task_id)
	return {"task_id": task["id"], "task_type": task["type"], "spec": task["spec"], "solution": task["solution"]}


# a task with hidden worlds, a line task, and the night-light with a light field
STOP = task_of("rn-02-distance-sensors", "stop-20")
LINE = task_of("rn-05-proportional-control", "two-sensors-p")
NIGHT = task_of("rn-07-mini-projects", "night-light")


class TestTheCourse(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.teacher = make_teacher("nv.courses.t1@codelab.test")
		import_lessons(str(LESSONS))

	def test_the_course_has_the_right_look_band_and_lessons(self):
		course = frappe.get_doc("Lab Course", "robot-navigation")
		self.assertEqual((course.category, course.grade_band), ("Robotics", "Grades 7-10"))
		self.assertIn("الروبوت", json.loads(course.translations)["ar"]["title"])
		lessons = frappe.get_all("Lab Lesson", filters={"course": "robot-navigation"}, pluck="name", order_by="sequence_in_course asc")
		self.assertEqual(len(lessons), 7)
		for lesson in lessons:
			count = frappe.db.count("Lab Task", {"parent": lesson})
			self.assertTrue(4 <= count <= 6, f"{lesson} has {count} tasks")
			self.assertTrue(json.loads(frappe.db.get_value("Lab Lesson", lesson, "translations"))["ar"]["title"])

	def test_navigation_tasks_are_stored_with_their_spec_and_canonical_answer(self):
		row = frappe.db.get_value("Lab Task", {"parent": "rn-02-distance-sensors", "task_id": "stop-20"}, ["task_type", "spec", "solution", "tests"], as_dict=True)
		self.assertEqual(row.task_type, "robot_nav")
		self.assertEqual(len(json.loads(row.spec)["hiddenWorlds"]), 2)  # kept on the server
		self.assertEqual(json.loads(row.solution)["mode"], "text")
		self.assertEqual(json.loads(row.tests), [])

	def test_the_last_lesson_carries_the_simulation_safety_note(self):
		note = frappe.db.get_value("Lab Lesson", "rn-07-mini-projects", "support_note")
		self.assertIn("simulations", note)
		self.assertIn("teacher", note)

	def test_the_test_builder_course_picker_lists_the_course_with_its_navigation_tasks(self):
		with as_user(self.teacher):
			courses = {c["slug"]: c for c in teacher.browse_course_tasks()}
		kinds = {t["task_type"] for lesson in courses["robot-navigation"]["lessons"] for t in lesson["tasks"]}
		self.assertIn("robot_nav", kinds)

	def test_importing_again_changes_nothing(self):
		self.assertEqual(import_lessons(str(LESSONS))["updated"], [])


class NavigationCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.t1 = make_teacher("nv.t1@codelab.test")
		cls.s1 = make_student("nv.s1@codelab.test")
		cls.class1 = make_class("Nv class", cls.t1, [cls.s1])

	def setUp(self):
		reset_save_rate_limit()
		make_activity_lesson("nv-lesson", tasks=[STOP, LINE, NIGHT])

	def configured(self):
		return mock.patch.dict(frappe.local.conf, {"codelab_marker_url": "http://marker.invalid", "codelab_marker_secret": "s" * 24})


class TestWhatStudentsAreSent(NavigationCase):
	def test_students_never_get_hidden_worlds_or_the_solution(self):
		with as_user(self.s1):
			lesson = api.get_lesson("nv-lesson")
			listing = json.dumps([api.list_lessons(), api.get_my_progress()])
		text = json.dumps(lesson)
		self.assertEqual([t["type"] for t in lesson["tasks"]], ["robot_nav", "robot_nav", "robot_nav"])
		self.assertEqual(lesson["tasks"][0]["spec"]["hiddenCount"], 2)
		self.assertNotIn("hiddenWorlds", text)
		for world in STOP["spec"]["hiddenWorlds"] + LINE["spec"]["hiddenWorlds"]:
			self.assertNotIn(json.dumps(world), text)
		self.assertNotIn('"solution"', text)
		self.assertNotIn(STOP["solution"]["text"].splitlines()[0], text)
		self.assertNotIn("hiddenWorlds", listing)

	def test_the_solution_is_only_given_after_an_attempt(self):
		with as_user(self.s1):
			with self.assertRaises(frappe.PermissionError):
				api.reveal_solution("nv-lesson", "stop-20")
			api.save_attempt("nv-lesson", "stop-20", json.dumps(STOP["solution"]), 0, 1)
			self.assertEqual(api.reveal_solution("nv-lesson", "stop-20")["solution"], STOP["solution"])


class TestCheckTask(NavigationCase):
	def test_the_marker_gets_the_hidden_worlds_and_the_student_gets_feedback_only(self):
		answer = {"mode": "text", "text": "drive(60)\n"}
		reply = marker_says(False, 0.5, {"stage": "ran", "worlds": [{"hidden": False, "passed": True, "end": "finished"}, {"hidden": True, "passed": False, "end": "crashed"}], "rules": []})
		with self.configured(), mock.patch.object(marking, "call_marker", return_value=reply) as call, as_user(self.s1):
			out = api.check_task("nv-lesson", "stop-20", json.dumps(answer))
		sent = call.call_args[0][0]
		self.assertEqual((sent["runtime"], sent["taskType"], sent["answer"]), ("task", "robot_nav", answer))
		self.assertEqual(len(sent["spec"]["hiddenWorlds"]), 2)  # the marker needs them
		self.assertEqual(out["details"]["worlds"][1], {"hidden": True, "passed": False, "end": "crashed"})
		self.assertNotIn("hiddenWorlds", json.dumps(out))

	def test_without_a_marker_the_student_is_told_and_nothing_is_guessed(self):
		with as_user(self.s1), self.assertRaises(CheckerUnavailable):
			api.check_task("nv-lesson", "stop-20", json.dumps(STOP["solution"]))


class TestInTimedTests(NavigationCase):
	def test_the_session_has_public_specs_only_and_the_marker_marks_it_with_the_full_spec(self):
		items = [
			{"item_type": "Code task", "marks": 5, "lesson": "nv-lesson", "task_id": "stop-20"},
			{"item_type": "Code task", "marks": 5, "lesson": "nv-lesson", "task_id": "night-light"},
		]
		test = make_test(self.t1, [self.class1], items=items)
		ids = item_names(test)
		with as_user(self.s1):
			attempt = api.start_test(test.name)["attempt"]
			session = api.get_test_session(test.name)
			text = json.dumps(session)
			self.assertEqual([i["task_type"] for i in session["items"]], ["robot_nav", "robot_nav"])
			for marker in ("hiddenWorlds", '"solution"'):
				self.assertNotIn(marker, text, marker)
			api.save_answer(attempt, ids[1], json.dumps(STOP["solution"]))
			api.save_answer(attempt, ids[2], json.dumps(NIGHT["solution"]))
			with mock.patch("frappe.enqueue"), self.configured():
				api.submit_test(attempt)
		with self.configured(), mock.patch.object(marking, "call_marker", side_effect=[marker_says(True), marker_says(False, 0.5)]) as call:
			marking.mark_attempt(attempt)
		jobs = [c[0][0] for c in call.call_args_list]
		self.assertEqual([j["taskType"] for j in jobs], ["robot_nav", "robot_nav"])
		self.assertEqual(len(jobs[0]["spec"]["hiddenWorlds"]), 2)
		scores = {a.item: a.final_score for a in service.answers_of(attempt)}
		self.assertEqual((scores[ids[1]], scores[ids[2]]), (5.0, 2.5))
