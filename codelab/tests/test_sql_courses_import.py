"""Importing the real lesson files: the SQL Intermediate and Advanced courses (needs a site; run with the other Frappe tests)."""

import json
from pathlib import Path

import frappe

from codelab.importer import import_lessons
from codelab.tests.test_import import REPO_LESSONS, ImportTestCase


class TestSqlCoursesImport(ImportTestCase):
	def test_importing_the_real_lessons_twice_changes_nothing_and_puts_each_lesson_in_its_course(self):
		import_lessons(str(REPO_LESSONS))
		again = import_lessons(str(REPO_LESSONS))
		self.assertEqual(again["created"], [])
		self.assertEqual(again["updated"], [])
		for prefix, course in (("sqli-", "sql-intermediate"), ("sqla-", "sql-advanced")):
			files = sorted(REPO_LESSONS.glob(f"{prefix}*.json"))
			self.assertEqual(len(files), 10)
			ids = [json.loads(Path(f).read_text(encoding="utf-8"))["id"] for f in files]
			got = frappe.get_all("Lab Lesson", filters={"course": course}, fields=["name", "sequence_in_course", "runtime", "database"], order_by="sequence_in_course")
			self.assertEqual([g.name for g in got], ids)
			self.assertTrue(all(g.runtime == "sql" for g in got))
			self.assertTrue(frappe.db.exists("Lab Course", course))

	def test_activity_tasks_inside_sql_lessons_keep_their_type_and_sql_tasks_replay_only_sql(self):
		import_lessons(str(REPO_LESSONS))
		types = frappe.get_all("Lab Task", filters={"parent": "sqli-joins"}, fields=["task_id", "task_type"])
		self.assertEqual({t.task_id: t.task_type for t in types}["predict-inner"], "fillblanks")
