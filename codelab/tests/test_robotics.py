"""The two robotics courses and their task types (robot_grid and circuit): import, what students are sent, server-side checking,
tests, the class leaderboard, and that older data is untouched.

Needs a Frappe site like the other tests (bench --site <site> run-tests --app codelab --module codelab.tests.test_robotics).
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
	make_lesson,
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


# robot task with hidden worlds, robot task with a class leaderboard, and circuit tasks with a table of situations
HIDDEN = task_of("rg-04-decisions", "bounce")
BOARD = task_of("rg-06-mini-challenges", "fewest-steps")
ALARM = task_of("ce-06-mini-projects", "burglar-alarm")
NIGHT = task_of("ce-05-sensors", "night-light")
PLAIN = task_of("rg-01-give-commands", "straight")


class RoboticsCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.t1 = make_teacher("rb.t1@codelab.test")
		cls.students = [make_student(f"rb.s{i}@codelab.test") for i in range(1, 6)]
		cls.s1, cls.s2, cls.s3, cls.s4, cls.s5 = cls.students
		cls.class1 = make_class("Rb class", cls.t1, cls.students[:4])

	def setUp(self):
		reset_save_rate_limit()
		make_activity_lesson("rb-lesson", tasks=[HIDDEN, BOARD, ALARM, NIGHT, PLAIN])

	def configured(self):
		return mock.patch.dict(frappe.local.conf, {"codelab_marker_url": "http://marker.invalid", "codelab_marker_secret": "s" * 24})


class TestTheCourses(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.teacher = make_teacher("rb.courses.t1@codelab.test")
		import_lessons(str(LESSONS))

	def test_both_courses_have_the_right_look_band_and_lessons(self):
		robot = frappe.get_doc("Lab Course", "robot-grid-world")
		circuits = frappe.get_doc("Lab Course", "circuits-basics")
		self.assertEqual((robot.category, robot.grade_band), ("Robotics", "Grades 4-7"))
		self.assertEqual((circuits.category, circuits.grade_band), ("Robotics", "Grades 5-9"))
		self.assertIn("الروبوت", json.loads(robot.translations)["ar"]["title"])
		self.assertIn("الدارات", json.loads(circuits.translations)["ar"]["title"])
		for slug in ("robot-grid-world", "circuits-basics"):
			lessons = frappe.get_all("Lab Lesson", filters={"course": slug}, pluck="name", order_by="sequence_in_course asc")
			self.assertEqual(len(lessons), 6, slug)
			for lesson in lessons:
				count = frappe.db.count("Lab Task", {"parent": lesson})
				self.assertTrue(4 <= count <= 6, f"{lesson} has {count} tasks")
				self.assertTrue(json.loads(frappe.db.get_value("Lab Lesson", lesson, "translations"))["ar"]["title"])

	def test_the_new_task_types_are_stored_with_their_spec_and_canonical_answer(self):
		for lesson_id, kind in (("rg-03-loops", "robot_grid"), ("ce-03-why-resistors", "circuit")):
			types = set(frappe.get_all("Lab Task", filters={"parent": lesson_id}, pluck="task_type"))
			self.assertIn(kind, types)
		row = frappe.db.get_value("Lab Task", {"parent": "rg-04-decisions", "task_id": "bounce"}, ["task_type", "spec", "solution", "tests"], as_dict=True)
		self.assertEqual(row.task_type, "robot_grid")
		self.assertEqual(len(json.loads(row.spec)["hiddenWorlds"]), 3)  # kept on the server
		self.assertEqual(json.loads(row.solution)["mode"], "text")
		self.assertEqual(json.loads(row.tests), [])

	def test_every_circuit_lesson_carries_the_safety_note(self):
		for lesson in frappe.get_all("Lab Lesson", filters={"course": "circuits-basics"}, pluck="name"):
			note = frappe.db.get_value("Lab Lesson", lesson, "support_note")
			self.assertIn("simulation", note)
			self.assertIn("teacher", note)

	def test_the_test_builder_course_picker_lists_both_courses_with_their_new_task_types(self):
		with as_user(self.teacher):
			courses = {c["slug"]: c for c in teacher.browse_course_tasks()}
		for slug, kind in (("robot-grid-world", "robot_grid"), ("circuits-basics", "circuit")):
			self.assertEqual(len(courses[slug]["lessons"]), 6)
			kinds = {t["task_type"] for lesson in courses[slug]["lessons"] for t in lesson["tasks"]}
			self.assertIn(kind, kinds)

	def test_importing_again_changes_nothing(self):
		self.assertEqual(import_lessons(str(LESSONS))["updated"], [])


class TestWhatStudentsAreSent(RoboticsCase):
	def test_students_never_get_hidden_worlds_the_solution_or_the_goal_table(self):
		with as_user(self.s1):
			lesson = api.get_lesson("rb-lesson")
			listing = json.dumps([api.list_lessons(), api.get_my_progress()])
		text = json.dumps(lesson)
		self.assertEqual([t["type"] for t in lesson["tasks"]], ["robot_grid", "robot_grid", "circuit", "circuit", "robot_grid"])
		# robot tasks: the world they see, how many hidden ones there are, never the hidden worlds or any solution
		self.assertEqual(lesson["tasks"][0]["spec"]["hiddenCount"], 3)
		self.assertNotIn("hiddenWorlds", text)
		for world in HIDDEN["spec"]["hiddenWorlds"]:
			self.assertNotIn(json.dumps(world), text)
		self.assertNotIn('"solution"', text)
		self.assertNotIn(HIDDEN["solution"]["text"].splitlines()[0], text)
		# circuit tasks: the parts and the situations to try, never what must be true or the structural rules
		for marker in ('"expect"', '"states"', '"rules"', "resistorInSeriesWithLed", '"ledMa"', '"totalMa"'):
			self.assertNotIn(marker, text, marker)
		alarm = lesson["tasks"][2]["spec"]
		self.assertEqual([s["label"] for s in alarm["situations"]], [s["label"] for s in ALARM["spec"]["states"]])
		self.assertTrue(all(set(s) == {"label", "inputs"} for s in alarm["situations"]))
		self.assertNotIn("hiddenWorlds", listing)
		self.assertNotIn('"expect"', listing)

	def test_the_solution_is_only_given_after_an_attempt(self):
		with as_user(self.s1):
			for task_id, solution in (("bounce", HIDDEN["solution"]), ("burglar-alarm", ALARM["solution"])):
				with self.assertRaises(frappe.PermissionError):
					api.reveal_solution("rb-lesson", task_id)
				api.save_attempt("rb-lesson", task_id, json.dumps(solution), 0, 1)
				self.assertEqual(api.reveal_solution("rb-lesson", task_id)["solution"], solution)


class TestCheckTask(RoboticsCase):
	def test_the_marker_gets_the_hidden_worlds_and_the_student_gets_feedback_only(self):
		answer = {"mode": "text", "text": "move_forward(1)\n"}
		reply = marker_says(False, 0.5, {"stage": "ran", "worlds": [{"hidden": False, "passed": True, "end": "finished"}, {"hidden": True, "passed": False, "end": "crashed"}], "rules": []})
		with self.configured(), mock.patch.object(marking, "call_marker", return_value=reply) as call, as_user(self.s1):
			out = api.check_task("rb-lesson", "bounce", json.dumps(answer))
		sent = call.call_args[0][0]
		self.assertEqual((sent["runtime"], sent["taskType"], sent["answer"]), ("task", "robot_grid", answer))
		self.assertEqual(len(sent["spec"]["hiddenWorlds"]), 3)  # the marker needs them
		self.assertEqual(out["details"]["worlds"][1], {"hidden": True, "passed": False, "end": "crashed"})
		self.assertNotIn("hiddenWorlds", json.dumps(out))

	def test_circuits_are_checked_on_the_marker_with_the_full_table(self):
		answer = {"parts": [], "wires": [], "inputs": {}}
		with self.configured(), mock.patch.object(marking, "call_marker", return_value=marker_says(False, 0, {"stage": "invalid", "problems": ["x"]})) as call, as_user(self.s1):
			api.check_task("rb-lesson", "burglar-alarm", json.dumps(answer))
		sent = call.call_args[0][0]
		self.assertEqual(sent["taskType"], "circuit")
		self.assertEqual(len(sent["spec"]["states"]), 4)
		self.assertIn("expect", sent["spec"]["states"][0])

	def test_without_a_marker_the_student_is_told_and_nothing_is_guessed(self):
		with as_user(self.s1), self.assertRaises(CheckerUnavailable):
			api.check_task("rb-lesson", "bounce", json.dumps(HIDDEN["solution"]))


class TestInTimedTests(RoboticsCase):
	def make(self):
		items = [
			{"item_type": "Code task", "marks": 5, "lesson": "rb-lesson", "task_id": "bounce"},
			{"item_type": "Code task", "marks": 5, "lesson": "rb-lesson", "task_id": "burglar-alarm"},
		]
		self.test = make_test(self.t1, [self.class1], items=items)
		self.ids = item_names(self.test)

	def test_the_session_has_public_specs_only(self):
		self.make()
		with as_user(self.s1):
			api.start_test(self.test.name)
			session = api.get_test_session(self.test.name)
		text = json.dumps(session)
		self.assertEqual([i["task_type"] for i in session["items"]], ["robot_grid", "circuit"])
		for marker in ("hiddenWorlds", '"expect"', '"rules"', '"solution"'):
			self.assertNotIn(marker, text, marker)

	def test_the_marker_marks_both_with_the_full_spec_and_no_code_is_run(self):
		self.make()
		robot = {"mode": "text", "text": HIDDEN["solution"]["text"]}
		circuit = ALARM["solution"]
		with as_user(self.s1):
			attempt = api.start_test(self.test.name)["attempt"]
			api.save_answer(attempt, self.ids[1], json.dumps(robot))
			api.save_answer(attempt, self.ids[2], json.dumps(circuit))
			with mock.patch("frappe.enqueue"), self.configured():
				api.submit_test(attempt)
		with self.configured(), mock.patch.object(marking, "call_marker", side_effect=[marker_says(True), marker_says(False, 0.75)]) as call:
			marking.mark_attempt(attempt)
		jobs = [c[0][0] for c in call.call_args_list]
		self.assertEqual([j["taskType"] for j in jobs], ["robot_grid", "circuit"])
		self.assertEqual([j["runtime"] for j in jobs], ["task", "task"])
		self.assertEqual(len(jobs[0]["spec"]["hiddenWorlds"]), 3)
		self.assertEqual(jobs[0]["answer"], robot)
		self.assertEqual(jobs[1]["answer"], circuit)
		scores = {a.item: a.final_score for a in service.answers_of(attempt)}
		self.assertEqual((scores[self.ids[1]], scores[self.ids[2]]), (5.0, 3.75))


class TestTheClassLeaderboard(RoboticsCase):
	def passes(self, steps):
		return {"passed": True, "score": 1, "details": {"metrics": {"steps": steps}}}

	def attempt(self, student, steps, *, passed=True, marker=None):
		reply = self.passes(steps) if marker is None else marker
		with self.configured(), mock.patch.object(marking, "check_activity", return_value=reply) as call, as_user(student):
			api.save_attempt("rb-lesson", "fewest-steps", json.dumps(BOARD["solution"]), int(passed), 1)
		return call

	def best(self, student):
		return frappe.db.get_value("Lab Task Progress", {"student": student, "lesson": "rb-lesson", "task_id": "fewest-steps"}, "best_metric")

	def test_the_best_step_count_comes_from_the_marker_and_only_ever_improves(self):
		self.attempt(self.s1, 30)
		self.assertEqual(self.best(self.s1), 30)
		self.attempt(self.s1, 35)
		self.assertEqual(self.best(self.s1), 30)
		self.attempt(self.s1, 24)
		self.assertEqual(self.best(self.s1), 24)

	def test_nothing_is_stored_when_the_marker_says_no_or_is_not_there(self):
		self.attempt(self.s2, 10, marker={"passed": False, "score": 0, "details": {}})  # the browser claimed a pass, the marker did not
		self.assertFalse(self.best(self.s2))
		with self.configured(), mock.patch.object(marking, "check_activity", side_effect=CheckerUnavailable("down")), as_user(self.s2):
			api.save_attempt("rb-lesson", "fewest-steps", json.dumps(BOARD["solution"]), 1, 1)
		self.assertFalse(self.best(self.s2))
		call = self.attempt(self.s2, 99, passed=False)  # a failed check never asks the marker
		call.assert_not_called()

	def test_a_task_without_a_leaderboard_never_asks_the_marker(self):
		with self.configured(), mock.patch.object(marking, "check_activity") as call, as_user(self.s1):
			api.save_attempt("rb-lesson", "straight", json.dumps(PLAIN["solution"]), 1, 1)
		call.assert_not_called()

	def test_the_stat_is_numbers_only_and_waits_for_three_results(self):
		self.attempt(self.s1, 25)
		with as_user(self.s1):
			self.assertFalse(api.get_task_stat("rb-lesson", "fewest-steps")["shown"])
		for student, steps in ((self.s2, 20), (self.s3, 30), (self.s4, 40)):
			self.attempt(student, steps)
		with as_user(self.s1):
			stat = api.get_task_stat("rb-lesson", "fewest-steps")
		self.assertEqual(stat, {"available": True, "in_class": True, "metric": "steps", "mine": 25, "shown": True, "out_of": 4, "best": 20, "rank": 2, "percentile": 67})
		text = json.dumps(stat)
		for person in self.students:
			self.assertNotIn(person, text)

	def test_students_outside_the_class_see_nothing_of_it(self):
		self.attempt(self.s1, 25)
		self.attempt(self.s5, 12)  # not in the class
		with as_user(self.s5):
			stat = api.get_task_stat("rb-lesson", "fewest-steps")
		self.assertEqual((stat["in_class"], stat["shown"]), (False, False))
		with as_user(self.s1):
			self.assertEqual(api.get_task_stat("rb-lesson", "fewest-steps")["out_of"], 1)  # the student outside the class is not counted

	def test_a_task_without_a_leaderboard_has_no_stat(self):
		with as_user(self.s1):
			self.assertEqual(api.get_task_stat("rb-lesson", "straight"), {"available": False})


class TestOlderDataIsUntouched(RoboticsCase):
	def test_progress_without_a_best_result_reads_as_before(self):
		make_lesson("rb-old-lesson", task_count=1)
		with as_user(self.s1):
			api.save_attempt("rb-old-lesson", "task1", "print('hello')", 2, 2)
			progress = api.get_my_progress()
		self.assertEqual(progress["rb-old-lesson"]["status"], "Completed")
		self.assertFalse(frappe.db.get_value("Lab Task Progress", {"student": self.s1, "lesson": "rb-old-lesson"}, "best_metric"))
		self.assertNotIn("best_metric", json.dumps(progress))
