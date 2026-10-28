"""The course AI Awareness and its four task types (ml_classify, ml_tree, ml_intent, ai_check): import (idempotent, existing progress
untouched), what students are sent (never hidden test sets, accuracy goals, challenge tiers or solutions), server-side checking through the
marker, timed tests, and storage compatibility.

Needs a Frappe site like the other tests (bench --site <site> run-tests --app codelab --module codelab.tests.test_ai_awareness).
The marker is mocked here; the real marker runs the same checkers (marker/test/ml.test.mjs).
"""

import json
from pathlib import Path
from unittest import mock

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.assess import marking, teacher
from codelab.challenges import CHALLENGE_TYPES
from codelab.exceptions import CheckerUnavailable
from codelab.importer import import_lessons
from codelab.tests.test_activities import marker_says
from codelab.tests.utils import (
	as_user,
	make_activity_lesson,
	make_class,
	make_student,
	make_teacher,
	prepare,
	reset_save_rate_limit,
)

LESSONS = Path(frappe.get_app_path("codelab")).parent / "frontend" / "src" / "lessons"
IDS = [
	"aw-01-what-is-ai",
	"aw-02-teach-a-classifier",
	"aw-03-decision-trees",
	"aw-04-chatbots-rules-or-learning",
	"aw-05-can-we-trust-ai-answers",
	"aw-06-mini-challenges",
]


def lesson_file(lesson_id):
	return json.loads((LESSONS / f"{lesson_id}.json").read_text(encoding="utf-8"))


def task_of(lesson_id, task_id):
	task = next(t for t in lesson_file(lesson_id)["tasks"] if t["id"] == task_id)
	return {"task_id": task["id"], "task_type": task["type"], "spec": task["spec"], "solution": task["solution"]}


CLASSIFY = task_of("aw-02-teach-a-classifier", "more-examples")
TREE = task_of("aw-03-decision-trees", "better-tree")
INTENT = task_of("aw-04-chatbots-rules-or-learning", "side-by-side")
CHECK = task_of("aw-05-can-we-trust-ai-answers", "no-source")
STARS = task_of("aw-06-mini-challenges", "tree-depth-two")


class AiCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.t1 = make_teacher("ai.t1@codelab.test")
		cls.students = [make_student(f"ai.s{i}@codelab.test") for i in range(1, 4)]
		cls.s1 = cls.students[0]
		cls.class1 = make_class("Ai class", cls.t1, cls.students)

	def setUp(self):
		reset_save_rate_limit()
		make_activity_lesson("ai-lesson", tasks=[CLASSIFY, TREE, INTENT, CHECK])

	def configured(self):
		return mock.patch.dict(frappe.local.conf, {"codelab_marker_url": "http://marker.invalid", "codelab_marker_secret": "s" * 24})


class TestTheCourse(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.teacher = make_teacher("ai.courses.t1@codelab.test")
		import_lessons(str(LESSONS))

	def test_the_course_has_its_category_band_lessons_and_arabic_titles(self):
		course = frappe.get_doc("Lab Course", "ai-awareness")
		self.assertEqual((course.category, course.grade_band), ("AI & Data", "Grades 5-8"))
		names = frappe.get_all("Lab Lesson", filters={"course": "ai-awareness"}, pluck="name", order_by="sequence_in_course asc")
		self.assertEqual(names, IDS)
		for lesson in names:
			self.assertTrue(json.loads(frappe.db.get_value("Lab Lesson", lesson, "translations"))["ar"]["title"], lesson)
			count = frappe.db.count("Lab Task", {"parent": lesson})
			self.assertTrue(3 <= count <= 5, f"{lesson} has {count} tasks")
		self.assertTrue(json.loads(course.translations)["ar"]["title"])

	def test_the_new_task_types_are_stored_with_their_spec_and_canonical_answer(self):
		row = frappe.db.get_value("Lab Task", {"parent": "aw-03-decision-trees", "task_id": "better-tree"}, ["task_type", "spec", "solution", "tests"], as_dict=True)
		self.assertEqual(row.task_type, "ml_tree")
		self.assertIn("hidden_test", json.loads(row.spec)["dataset"]["splits"])  # kept on the server
		self.assertIn("tree", json.loads(row.solution))
		self.assertEqual(json.loads(row.tests), [])
		for lesson, task_id, kind in (("aw-02-teach-a-classifier", "teach-shapes", "ml_classify"), ("aw-04-chatbots-rules-or-learning", "side-by-side", "ml_intent"), ("aw-05-can-we-trust-ai-answers", "easy-claims", "ai_check")):
			self.assertEqual(frappe.db.get_value("Lab Task", {"parent": lesson, "task_id": task_id}, "task_type"), kind)

	def test_the_test_builder_course_picker_lists_the_course(self):
		with as_user(self.teacher):
			courses = {c["slug"]: c for c in teacher.browse_course_tasks()}
		self.assertEqual(len(courses["ai-awareness"]["lessons"]), 6)
		kinds = {t["task_type"] for lesson in courses["ai-awareness"]["lessons"] for t in lesson["tasks"]}
		self.assertTrue({"ml_classify", "ml_tree", "ml_intent", "ai_check"} <= kinds)

	def test_importing_again_changes_nothing(self):
		self.assertEqual(import_lessons(str(LESSONS))["updated"], [])
		self.assertEqual(frappe.db.count("Lab Course", {"slug": "ai-awareness"}), 1)

	def test_the_two_task_types_with_stars_are_challenge_types(self):
		self.assertTrue({"ml_classify", "ml_tree"} <= set(CHALLENGE_TYPES))


class TestImportKeepsProgress(AiCase):
	def test_importing_the_course_does_not_touch_existing_attempts_and_progress(self):
		with as_user(self.s1):
			api.save_attempt("ai-lesson", "better-tree", json.dumps(TREE["solution"]), 1, 1)
		fields = ["name", "student", "lesson", "task_id", "modified"]
		attempts = frappe.get_all("Lab Task Attempt", fields=fields, order_by="name asc")
		progress = frappe.get_all("Lab Task Progress", fields=fields, order_by="name asc")
		self.assertTrue(attempts and progress)
		import_lessons(str(LESSONS))
		import_lessons(str(LESSONS))
		self.assertEqual(attempts, frappe.get_all("Lab Task Attempt", fields=fields, order_by="name asc"))
		self.assertEqual(progress, frappe.get_all("Lab Task Progress", fields=fields, order_by="name asc"))


class TestWhatStudentsAreSent(AiCase):
	def test_students_never_get_hidden_test_sets_accuracy_goals_or_solutions(self):
		with as_user(self.s1):
			lesson = api.get_lesson("ai-lesson")
			listing = json.dumps([api.list_lessons(), api.get_my_progress()])
		text = json.dumps(lesson)
		self.assertEqual([t["type"] for t in lesson["tasks"]], ["ml_classify", "ml_tree", "ml_intent", "ai_check"])
		for bad in ("hidden_test", "hiddenPhrases", "minAccuracy", "rulesAccuracy", "learnAccuracy", '"solution"', '"verdict"'):
			self.assertNotIn(bad, text, bad)
			self.assertNotIn(bad, listing, bad)
		classify = lesson["tasks"][0]["spec"]
		self.assertEqual(classify["hiddenCount"], 24)
		pool = set(CLASSIFY["spec"]["dataset"]["splits"]["train"])
		self.assertTrue(all("y" not in r for r in classify["dataset"]["rows"] if r["id"] in pool))  # the pool's true labels are not sent
		for row in CLASSIFY["spec"]["dataset"]["rows"]:
			if row["id"] in CLASSIFY["spec"]["dataset"]["splits"]["hidden_test"]:
				self.assertNotIn(json.dumps(row["x"]), json.dumps(classify))
		tree = lesson["tasks"][1]["spec"]
		self.assertEqual(tree["hiddenCount"], 16)
		for phrase in INTENT["spec"]["hiddenPhrases"]:
			self.assertNotIn(phrase["text"], text)
		self.assertNotIn("reason", json.dumps(lesson["tasks"][3]["spec"]))

	def test_the_challenge_tiers_are_never_sent(self):
		make_activity_lesson("ai-stars", tasks=[STARS])
		with as_user(self.s1):
			spec = api.get_lesson("ai-stars")["tasks"][0]["spec"]
		self.assertEqual(spec["challenge"], {"metric": "accuracy", "better": "higher"})
		self.assertNotIn("tiers", json.dumps(spec))

	def test_the_solution_is_only_given_after_an_attempt(self):
		with as_user(self.s1):
			for task_id, solution in (("better-tree", TREE["solution"]), ("no-source", CHECK["solution"])):
				with self.assertRaises(frappe.PermissionError):
					api.reveal_solution("ai-lesson", task_id)
				api.save_attempt("ai-lesson", task_id, json.dumps(solution), 0, 1)
				self.assertEqual(api.reveal_solution("ai-lesson", task_id)["solution"], solution)


class TestCheckTask(AiCase):
	def test_the_marker_gets_the_hidden_set_and_the_student_gets_numbers_only(self):
		answer = {"tree": {"label": "play"}}
		details = {"hidden": {"total": 16, "correct": 8, "accuracy": 50}, "goals": [{"rule": "minAccuracy", "ok": False}]}
		with self.configured(), mock.patch.object(marking, "call_marker", return_value=marker_says(False, 0.3, details)) as call, as_user(self.s1):
			out = api.check_task("ai-lesson", "better-tree", json.dumps(answer))
		sent = call.call_args[0][0]
		self.assertEqual((sent["runtime"], sent["taskType"], sent["answer"]), ("task", "ml_tree", answer))
		self.assertIn("hidden_test", sent["spec"]["dataset"]["splits"])  # the marker needs it
		self.assertEqual(out["details"]["hidden"]["accuracy"], 50)
		self.assertNotIn("hidden_test", json.dumps(out))

	def test_without_a_marker_nothing_is_guessed(self):
		with as_user(self.s1), self.assertRaises(CheckerUnavailable):
			api.check_task("ai-lesson", "no-source", json.dumps(CHECK["solution"]))


class TestStorageCompatibility(AiCase):
	def test_answers_are_stored_as_json_text_in_the_existing_field_and_come_back_unchanged(self):
		with as_user(self.s1):
			for task_id, solution in (("more-examples", CLASSIFY["solution"]), ("better-tree", TREE["solution"]), ("side-by-side", INTENT["solution"]), ("no-source", CHECK["solution"])):
				api.save_attempt("ai-lesson", task_id, json.dumps(solution), 1, 1)
		for task_id, solution in (("more-examples", CLASSIFY["solution"]), ("better-tree", TREE["solution"])):
			code = frappe.db.get_value("Lab Task Attempt", {"lesson": "ai-lesson", "task_id": task_id}, "code")
			self.assertEqual(json.loads(code), solution)

