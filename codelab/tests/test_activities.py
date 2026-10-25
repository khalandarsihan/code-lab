"""Activities (non-code tasks): storage, what students are sent, server-side checking, tests and teacher views."""

import json
import tempfile
from pathlib import Path
from unittest import mock

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.assess import marking, service, teacher
from codelab.exceptions import CheckerUnavailable, InvalidAttempt
from codelab.importer import import_lessons
from codelab.tests.utils import (
	ACTIVITY_TASKS,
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

SECRET_MARKERS = ("SECRET-", "explanation", "reason", "feedback", "suspicious", '"correct"', '"safe"', "unsafe")


def marker_says(passed, score=None, details=None):
	"""A stand-in for the marker's reply to an activity job."""
	score = (1 if passed else 0) if score is None else score
	return {"ok": True, "results": [{"label": "Task", "pass": passed}], "run_error": None, "task": {"passed": passed, "score": score, "details": details or {}}}


class ActivityCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.t1 = make_teacher("ac.t1@codelab.test")
		cls.s1 = make_student("ac.s1@codelab.test")
		cls.s2 = make_student("ac.s2@codelab.test")
		cls.class1 = make_class("Ac class", cls.t1, [cls.s1, cls.s2])

	def setUp(self):
		reset_save_rate_limit()
		make_activity_lesson("ac-lesson")

	def configured(self):
		return mock.patch.dict(frappe.local.conf, {"codelab_marker_url": "http://marker.invalid", "codelab_marker_secret": "s" * 24})


class TestStorageAndValidation(ActivityCase):
	def test_an_activity_is_stored_with_its_type_spec_and_canonical_answer(self):
		row = frappe.db.get_value("Lab Task", {"parent": "ac-lesson", "task_id": "quiz"}, ["task_type", "spec", "solution", "tests"], as_dict=True)
		self.assertEqual(row.task_type, "mcq")
		self.assertEqual(json.loads(row.spec)["correct"], [1])
		self.assertEqual(json.loads(row.solution), {"selected": [1]})
		self.assertEqual(json.loads(row.tests), [])

	def test_existing_code_tasks_stay_code_tasks(self):
		make_lesson("ac-code")
		types = set(frappe.get_all("Lab Task", filters={"parent": "ac-code"}, pluck="task_type"))
		self.assertEqual(types, {"code"})

	def test_bad_activities_are_refused(self):
		def lesson(task, **extra):
			doc = {"doctype": "Lab Lesson", "lesson_id": "ac-bad", "track": "python", "title": "x", "grade": 5, "runtime": "activity", "story": "s", "is_published": 0, "tasks": [task], **extra}
			return frappe.get_doc(doc).insert(ignore_permissions=True)

		good = ACTIVITY_TASKS[0]
		base = {"task_id": "t1", "sequence": 1, "instruction": "i", "hints": "[]", "tests": "[]"}
		cases = {
			"unknown type": {**base, "task_type": "magic", "spec": json.dumps(good["spec"]), "solution": json.dumps(good["solution"])},
			"no spec": {**base, "task_type": "mcq", "spec": "", "solution": json.dumps(good["solution"])},
			"spec not an object": {**base, "task_type": "mcq", "spec": "[1]", "solution": json.dumps(good["solution"])},
			"spec of another type": {**base, "task_type": "match", "spec": json.dumps(good["spec"]), "solution": json.dumps(good["solution"])},
			"no solution": {**base, "task_type": "mcq", "spec": json.dumps(good["spec"]), "solution": ""},
			"code task in an activity lesson": {**base, "task_type": "code", "tests": json.dumps([{"label": "x", "stdoutIncludes": "x"}]), "solution": "x"},
		}
		for name, task in cases.items():
			with self.subTest(name), self.assertRaises(frappe.ValidationError):
				lesson(task)

	def test_the_activity_runtime_is_a_valid_choice(self):
		options = frappe.get_meta("Lab Lesson").get_field("runtime").options.split("\n")
		self.assertIn("activity", options)
		types = frappe.get_meta("Lab Task").get_field("task_type").options.split("\n")
		self.assertEqual(types[0], "code")
		self.assertEqual(frappe.get_meta("Lab Task").get_field("task_type").default, "code")


class TestImporter(ActivityCase):
	def write(self, folder, lesson):
		(Path(folder) / f"{lesson['id']}.json").write_text(json.dumps(lesson), encoding="utf-8")

	def lesson_json(self, **over):
		quiz = ACTIVITY_TASKS[0]
		lesson = {
			"id": "ac-imported",
			"track": "Activities",
			"runtime": "activity",
			"title": "Imported",
			"grade": 5,
			"story": "Hello",
			"tasks": [{"id": "q1", "type": "mcq", "instruction": "Pick one", "hints": ["h"], "spec": quiz["spec"], "solution": quiz["solution"]}],
			**over,
		}
		return lesson

	def test_import_creates_updates_and_is_idempotent_without_touching_progress(self):
		with tempfile.TemporaryDirectory() as folder:
			self.write(folder, self.lesson_json(course="python-basics"))
			first = import_lessons(folder)
			self.assertIn("ac-imported", first["created"])
			task = frappe.db.get_value("Lab Task", {"parent": "ac-imported", "task_id": "q1"}, ["task_type", "spec", "solution"], as_dict=True)
			self.assertEqual(task.task_type, "mcq")
			self.assertEqual(json.loads(task.solution), {"selected": [1]})
			self.assertEqual(json.loads(task.spec)["options"][1], "Hard disk")

			again = import_lessons(folder)
			self.assertIn("ac-imported", again["unchanged"])

			# A student has worked on it; a later import with a changed spec keeps their progress.
			frappe.get_doc({"doctype": "Lab Task Progress", "student": self.s1, "lesson": "ac-imported", "task_id": "q1", "status": "Completed", "attempts": 1}).insert(ignore_permissions=True)
			changed = self.lesson_json(course="python-basics")
			changed["tasks"][0]["spec"] = {**changed["tasks"][0]["spec"], "explanation": "Changed text."}
			self.write(folder, changed)
			result = import_lessons(folder)
			self.assertIn("ac-imported", result["updated"])
			self.assertEqual(frappe.db.get_value("Lab Task Progress", {"student": self.s1, "lesson": "ac-imported", "task_id": "q1"}, "status"), "Completed")
			self.assertIn("Changed text.", frappe.db.get_value("Lab Task", {"parent": "ac-imported", "task_id": "q1"}, "spec"))

	def test_a_broken_activity_rolls_the_whole_import_back(self):
		with tempfile.TemporaryDirectory() as folder:
			bad = self.lesson_json(id="ac-broken", course="python-basics")
			bad["tasks"][0]["spec"] = {"nonsense": True}
			self.write(folder, self.lesson_json(id="ac-fine", course="python-basics"))
			self.write(folder, bad)
			with self.assertRaises(Exception):  # noqa: B017 - any validation error
				import_lessons(folder)
			self.assertFalse(frappe.db.exists("Lab Lesson", "ac-fine"))

	def test_old_lesson_files_without_a_type_still_import_as_code(self):
		with tempfile.TemporaryDirectory() as folder:
			self.write(
				folder,
				{
					"id": "ac-old", "track": "Python", "runtime": "python", "title": "Old", "grade": 6, "story": "s", "starter": "",
					"tasks": [{"id": "t1", "instruction": "i", "hints": [], "solution": "print(1)", "tests": [{"label": "x", "stdoutIncludes": "1"}]}],
				},
			)  # fmt: skip
			import_lessons(folder)
		self.assertEqual(frappe.db.get_value("Lab Task", {"parent": "ac-old", "task_id": "t1"}, "task_type"), "code")


class TestWhatStudentsAreSent(ActivityCase):
	def test_get_lesson_sends_the_type_and_public_spec_only(self):
		with as_user(self.s1):
			lesson = api.get_lesson("ac-lesson")
		self.assertEqual([t["type"] for t in lesson["tasks"]], ["mcq", "hotspot", "scenario"])
		text = json.dumps(lesson)
		for marker in ("SECRET-", "suspicious", '"correct"', '"safe"', "unsafe", "feedback", "explanation", "solution"):
			self.assertNotIn(marker, text, marker)
		quiz = lesson["tasks"][0]
		self.assertEqual(quiz["spec"]["options"], ["Mouse", "Hard disk", "Speaker"])
		self.assertEqual(quiz["tests"], [])
		story = lesson["tasks"][2]["spec"]
		self.assertTrue(story["nodes"]["n2"]["end"] is True and story["nodes"]["n3"]["end"] is True)
		self.assertEqual(lesson["runtime"], "activity")

	def test_the_solution_is_only_given_after_an_attempt(self):
		with as_user(self.s1):
			with self.assertRaises(frappe.PermissionError):
				api.reveal_solution("ac-lesson", "quiz")
			api.save_attempt("ac-lesson", "quiz", json.dumps({"selected": [0]}), 0, 1)
			solution = api.reveal_solution("ac-lesson", "quiz")["solution"]
		self.assertEqual(solution, {"selected": [1]})

	def test_the_lesson_list_and_course_pages_do_not_carry_specs(self):
		with as_user(self.s1):
			text = json.dumps([api.list_lessons(), api.get_my_progress()])
		self.assertNotIn("SECRET-", text)


class TestCheckTask(ActivityCase):
	def test_without_a_marker_the_student_is_told_and_nothing_is_guessed(self):
		with as_user(self.s1), self.assertRaises(CheckerUnavailable) as caught:
			api.check_task("ac-lesson", "quiz", json.dumps({"selected": [1]}))
		self.assertEqual(caught.exception.http_status_code, 503)

	def test_the_marker_gets_the_full_spec_and_the_answer_and_the_student_gets_feedback_only(self):
		reply = marker_says(False, 0, {"answered": True, "explanation": "Because."})
		with self.configured(), mock.patch.object(marking, "call_marker", return_value=reply) as call, as_user(self.s1):
			out = api.check_task("ac-lesson", "quiz", json.dumps({"selected": [0]}))
		sent = call.call_args[0][0]
		self.assertEqual(sent["runtime"], "task")
		self.assertEqual(sent["taskType"], "mcq")
		self.assertEqual(sent["spec"]["correct"], [1])  # the marker needs the key
		self.assertEqual(sent["answer"], {"selected": [0]})
		self.assertEqual(out, {"passed": False, "score": 0, "details": {"answered": True, "explanation": "Because."}})
		self.assertNotIn("SECRET-REASON", json.dumps(out))

	def test_a_marker_that_is_down_is_a_clear_error_not_a_pass(self):
		with self.configured(), mock.patch.object(marking, "call_marker", side_effect=marking.MarkerUnavailable("down")), as_user(self.s1):
			with self.assertRaises(CheckerUnavailable):
				api.check_task("ac-lesson", "quiz", json.dumps({"selected": [1]}))

	def test_bad_requests(self):
		make_lesson("ac-plain")
		with self.configured(), as_user(self.s1):
			with self.assertRaises(InvalidAttempt):
				api.check_task("ac-lesson", "quiz", "not json")
			with self.assertRaises(InvalidAttempt):
				api.check_task("ac-lesson", "quiz", json.dumps(["selected"]))
			with self.assertRaises(InvalidAttempt):
				api.check_task("ac-lesson", "quiz", json.dumps({"selected": [1], "pad": "x" * 30_000}))
			with self.assertRaises(InvalidAttempt):
				api.check_task("ac-plain", "task1", json.dumps({}))  # a code task is checked in the browser
			with self.assertRaises(frappe.DoesNotExistError):
				api.check_task("ac-lesson", "nope", json.dumps({}))
		frappe.db.set_value("Lab Lesson", "ac-lesson", "is_published", 0)
		with self.configured(), as_user(self.s1), self.assertRaises(frappe.DoesNotExistError):
			api.check_task("ac-lesson", "quiz", json.dumps({"selected": [1]}))

	def test_guests_and_strangers_cannot_check(self):
		with as_user("Guest"), self.assertRaises(frappe.AuthenticationError):
			api.check_task("ac-lesson", "quiz", json.dumps({"selected": [1]}))
		outsider = frappe.get_doc({"doctype": "User", "email": "ac.out@codelab.test", "first_name": "Out", "send_welcome_email": 0}).insert(ignore_permissions=True).name
		with as_user(outsider), self.assertRaises(frappe.PermissionError):
			api.check_task("ac-lesson", "quiz", json.dumps({"selected": [1]}))


class TestSaveAttempt(ActivityCase):
	def test_an_activity_counts_as_one_check_and_its_answer_is_stored_as_json(self):
		with as_user(self.s1):
			result = api.save_attempt("ac-lesson", "quiz", json.dumps({"selected": [1]}), 1, 1)
		self.assertTrue(result["passed"])
		self.assertEqual(result["progress"]["status"], "Completed")
		stored = frappe.db.get_value("Lab Task Attempt", result["attempt"], "code")
		self.assertEqual(json.loads(stored), {"selected": [1]})

	def test_the_totals_must_match_the_one_check(self):
		with as_user(self.s1):
			with self.assertRaises(InvalidAttempt):
				api.save_attempt("ac-lesson", "quiz", json.dumps({"selected": [1]}), 2, 2)
			with self.assertRaises(InvalidAttempt):
				api.save_attempt("ac-lesson", "quiz", "plain text", 0, 1)

	def test_old_attempts_and_progress_are_untouched_by_the_new_fields(self):
		make_lesson("ac-old-lesson", task_count=1)
		with as_user(self.s1):
			api.save_attempt("ac-old-lesson", "task1", "print('hello')", 2, 2)
			progress = api.get_my_progress()
		self.assertEqual(progress["ac-old-lesson"]["status"], "Completed")
		self.assertEqual(frappe.db.get_value("Lab Task Attempt", {"lesson": "ac-old-lesson"}, "code"), "print('hello')")


class TestInTimedTests(ActivityCase):
	def make(self, release="Immediately after submit", allow_check=0):
		items = [
			{"item_type": "Code task", "marks": 4, "lesson": "ac-lesson", "task_id": "quiz"},
			{"item_type": "Code task", "marks": 6, "lesson": "ac-lesson", "task_id": "spot"},
			{"item_type": "Multiple choice", "marks": 1, "question": "q", "options": json.dumps(["a", "b"]), "correct_option": 0},
		]
		self.test = make_test(self.t1, [self.class1], items=items, release=release, allow_check=allow_check)
		self.ids = item_names(self.test)

	def test_any_lesson_task_can_be_an_item_and_students_get_the_public_spec(self):
		self.make()
		with as_user(self.s1):
			api.start_test(self.test.name)
			session = api.get_test_session(self.test.name)
		quiz, spot, mcq = session["items"]
		self.assertEqual((quiz["type"], quiz["task_type"], spot["task_type"], mcq["type"]), ("task", "mcq", "hotspot", "mcq"))
		text = json.dumps(session)
		for marker in ("SECRET-", "suspicious", '"correct"', "feedback"):
			self.assertNotIn(marker, text, marker)
		self.assertEqual(quiz["task"]["tests"], [])
		self.assertEqual(session["answers"], {})

	def test_answers_must_be_json_objects(self):
		self.make()
		with as_user(self.s1):
			attempt = api.start_test(self.test.name)["attempt"]
			with self.assertRaises(InvalidAttempt):
				api.save_answer(attempt, self.ids[1], "plain text")
			with self.assertRaises(InvalidAttempt):
				api.save_answer(attempt, self.ids[1], json.dumps([1]))
			with self.assertRaises(InvalidAttempt):
				api.save_answer(attempt, self.ids[1], json.dumps({"selected": [1], "pad": "x" * 25_000}))
			api.save_answer(attempt, self.ids[1], json.dumps({"selected": [1]}))
			self.assertEqual(api.get_test_session(self.test.name)["answers"][self.ids[1]], json.dumps({"selected": [1]}))

	def test_marking_uses_the_marker_without_running_code_and_scores_by_the_checker(self):
		self.make()
		with as_user(self.s1):
			attempt = api.start_test(self.test.name)["attempt"]
			api.save_answer(attempt, self.ids[1], json.dumps({"selected": [1]}))
			api.save_answer(attempt, self.ids[2], json.dumps({"selected": ["from"]}))
			api.save_answer(attempt, self.ids[3], "0")
			with mock.patch("frappe.enqueue"), self.configured():
				api.submit_test(attempt)
		replies = [marker_says(True), marker_says(False, 0.5, {"feedback": [{"id": "from", "correct": True, "reason": "SECRET-REASON-FROM"}], "missed": 1})]
		with self.configured(), mock.patch.object(marking, "call_marker", side_effect=replies) as call:
			marking.mark_attempt(attempt)
		jobs = [c[0][0] for c in call.call_args_list]
		self.assertEqual([j["runtime"] for j in jobs], ["task", "task"])
		self.assertEqual(jobs[1]["answer"], {"selected": ["from"]})
		first, second = (a for a in service.answers_of(attempt) if a.item in (self.ids[1], self.ids[2]))
		self.assertEqual((first.final_score, second.final_score), (4.0, 3.0))  # 4 marks x 1, 6 marks x 0.5
		self.assertEqual(json.loads(second.auto_details)["tests_passed"], 0)
		row = frappe.db.get_value("Lab Test Attempt", attempt, ["status", "total_score"], as_dict=True)
		self.assertEqual((row.status, row.total_score), ("Marked", 8.0))  # + the quiz question: 1 mark

	def test_the_marker_is_not_asked_about_a_blank_activity(self):
		self.make()
		with as_user(self.s1):
			attempt = api.start_test(self.test.name)["attempt"]
			with mock.patch("frappe.enqueue"), self.configured():
				api.submit_test(attempt)
		with self.configured(), mock.patch.object(marking, "call_marker") as call:
			marking.mark_attempt(attempt)
		call.assert_not_called()
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", attempt, "total_score"), 0)

	def test_the_result_after_release_shows_feedback_but_no_spec_secrets(self):
		self.make()
		with as_user(self.s1):
			attempt = api.start_test(self.test.name)["attempt"]
			api.save_answer(attempt, self.ids[1], json.dumps({"selected": [0]}))
			with mock.patch("frappe.enqueue"), self.configured():
				api.submit_test(attempt)
		with self.configured(), mock.patch.object(marking, "call_marker", return_value=marker_says(False, 0, {"explanation": "Because."})):
			marking.mark_attempt(attempt)
		with as_user(self.s1):
			result = api.get_test_result(attempt)
		item = result["items"][0]
		self.assertEqual(item["task_type"], "mcq")
		self.assertEqual(item["feedback"]["task"], {"explanation": "Because."})
		text = json.dumps(result)
		for marker in ("SECRET-", "suspicious", '"correct"'):
			self.assertNotIn(marker, text, marker)

	def test_teachers_see_the_type_the_public_spec_and_the_canonical_answer(self):
		self.make()
		with as_user(self.s1):
			attempt = api.start_test(self.test.name)["attempt"]
			api.save_answer(attempt, self.ids[1], json.dumps({"selected": [2]}))
			with mock.patch("frappe.enqueue"):
				api.submit_test(attempt)
		with as_user(self.t1):
			detail = teacher.get_attempt_detail(attempt)
			browse = teacher.browse_course_tasks()
			built = teacher.get_test(self.test.name)
		entry = detail["answers"][0]
		self.assertEqual((entry["task_type"], entry["solution"]), ("mcq", {"selected": [1]}))
		self.assertEqual(json.loads(entry["answer"]), {"selected": [2]})
		self.assertEqual(entry["spec"]["options"], ["Mouse", "Hard disk", "Speaker"])
		self.assertNotIn("correct", entry["spec"])
		self.assertEqual(built["items"][0]["task_type"], "mcq")
		tasks = [t for c in browse for lesson in c["lessons"] if lesson["id"] == "ac-lesson" for t in lesson["tasks"]]
		self.assertEqual([t["task_type"] for t in tasks], ["mcq", "hotspot", "scenario"])

	def test_students_cannot_use_the_teacher_views_of_a_task(self):
		self.make()
		with as_user(self.s1):
			with self.assertRaises(frappe.PermissionError):
				teacher.browse_course_tasks()
			with self.assertRaises(frappe.PermissionError):
				api.get_attempt_code("anything")


class TestHeatmapAndAttemptViews(ActivityCase):
	def test_the_heatmap_cell_and_attempt_code_name_the_type_and_give_the_public_spec(self):
		with as_user(self.s1):
			result = api.save_attempt("ac-lesson", "spot", json.dumps({"selected": ["from"]}), 0, 1)
		with as_user(self.t1):
			cell = api.get_heatmap_cell(self.class1, self.s1, "ac-lesson", "spot")
			code = api.get_attempt_code(result["attempt"])
		for out in (cell, code):
			self.assertEqual(out["task_type"], "hotspot")
			self.assertNotIn("suspicious", json.dumps(out["spec"]))
		self.assertEqual(json.loads(cell["latest_code"]), {"selected": ["from"]})


class TestPatch(ActivityCase):
	def test_the_patch_gives_untyped_tasks_the_type_code_and_changes_nothing_else(self):
		make_lesson("ac-patch", task_count=1)
		name = frappe.db.get_value("Lab Task", {"parent": "ac-patch"}, "name")
		frappe.db.set_value("Lab Task", name, "task_type", "")
		from codelab.patches import set_default_task_type

		set_default_task_type.execute()
		set_default_task_type.execute()  # safe to run again
		self.assertEqual(frappe.db.get_value("Lab Task", name, "task_type"), "code")
		self.assertEqual(frappe.db.get_value("Lab Task", {"parent": "ac-lesson", "task_id": "quiz"}, "task_type"), "mcq")
