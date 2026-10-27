"""Python Intermediate and Advanced on a site: importer idempotency, path metadata, the API, final tests and (with a marker) marking.

These need a Frappe site (CI runs them with the whole suite). The pure-Python rules are in test_paths.py and test_final_tests.py.
"""

import json
import os
import unittest
from pathlib import Path
from unittest import mock

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.assess import marking
from codelab.final_tests import create_final_test, read_specs
from codelab.importer import import_lessons
from codelab.tests.utils import (
	as_user,
	item_names,
	make_class,
	make_student,
	make_teacher,
	make_test,
	prepare,
	reset_save_rate_limit,
)

URL = os.environ.get("CODELAB_TEST_MARKER_URL")
SECRET = os.environ.get("CODELAB_TEST_MARKER_SECRET")


class TestPythonCourses(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		import_lessons()
		cls.teacher = make_teacher("pc.t1@codelab.test")
		cls.student = make_student("pc.s1@codelab.test")
		cls.klass = make_class("Pc class", cls.teacher, [cls.student])

	def test_importing_twice_changes_nothing(self):
		again = import_lessons()
		self.assertEqual((again["created"], again["updated"], again["removed"]), ([], [], []))
		self.assertIn("pyi-functions", again["unchanged"])
		self.assertIn("pya-final-project", again["unchanged"])

	def test_the_three_levels_sit_on_the_python_path(self):
		rows = frappe.get_all("Lab Course", filters={"learning_path": "python"}, fields=["name", "path_level", "recommended_prerequisite"])
		self.assertEqual({r.name: r.path_level for r in rows}, {"python-basics": "beginner", "python-intermediate": "intermediate", "python-advanced": "advanced"})
		self.assertEqual({r.name: r.recommended_prerequisite for r in rows}["python-advanced"], "python-intermediate")

	def test_beginner_lessons_stay_in_beginner(self):
		self.assertEqual(frappe.db.get_value("Lab Lesson", "py-loops", "course"), "python-basics")
		self.assertEqual(frappe.db.count("Lab Lesson", {"course": "python-intermediate"}), 10)
		self.assertEqual(frappe.db.count("Lab Lesson", {"course": "python-advanced"}), 10)

	def test_the_api_reports_path_and_levels(self):
		with as_user(self.student):
			courses = {c["slug"]: c for c in api.get_courses()}
			self.assertEqual(courses["python-intermediate"]["path"], "python")
			self.assertEqual(courses["python-intermediate"]["level"], "intermediate")
			detail = api.get_course("python-intermediate")
		self.assertEqual([lv["level"] for lv in detail["path_levels"]], ["beginner", "intermediate", "advanced"])

	def test_final_tests_are_created_once_as_drafts(self):
		for spec in read_specs():
			first = create_final_test(spec, self.teacher, [self.klass])
			self.assertEqual(create_final_test(spec, self.teacher, [self.klass]), first)
			doc = frappe.get_doc("Lab Test", first)
			self.assertEqual((doc.is_published, doc.course), (0, spec["course"]))
			kinds = {i.item_type for i in doc.items}
			self.assertEqual(kinds, {"Multiple choice", "Code task"})
			self.assertGreater(doc.total_marks, 0)

	@unittest.skipUnless(URL and SECRET, "no marker configured for the tests")
	def test_a_files_task_is_marked_by_the_real_marker(self):
		reset_save_rate_limit()
		lesson_file = Path(frappe.get_app_path("codelab")).parent / "frontend" / "src" / "lessons" / "pyi-05-files-and-errors.json"
		solution = json.loads(lesson_file.read_text(encoding="utf-8"))["tasks"][0]["solution"]
		test = make_test(self.teacher, [self.klass], items=[{"item_type": "Code task", "marks": 2, "lesson": "pyi-files-errors", "task_id": "write-read"}], release="Immediately after submit")
		ids = item_names(test)
		conf = mock.patch.dict(frappe.local.conf, {"codelab_marker_url": URL, "codelab_marker_secret": SECRET})
		with conf, mock.patch("frappe.enqueue"), as_user(self.student):
			attempt = api.start_test(test.name)["attempt"]
			api.save_answer(attempt, ids[1], solution)
			api.submit_test(attempt)
		with conf:
			marking.mark_attempt(attempt)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", attempt, "percentage"), 100)
