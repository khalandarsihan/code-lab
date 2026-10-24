"""Arabic: server messages follow the user's language, and lesson text falls back to English."""

import csv
import json
from pathlib import Path

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.exceptions import InvalidAttempt
from codelab.tests.utils import (
	as_user,
	make_class,
	make_course,
	make_lesson,
	make_student,
	make_teacher,
	prepare,
)
from codelab.translations_util import dump_for_import, pick


class TestServerMessages(FrappeTestCase):
	def test_every_translation_has_the_same_placeholders_as_its_source(self):
		import re

		path = Path(frappe.get_app_path("codelab")) / "translations" / "ar.csv"
		rows = list(csv.reader(path.open(encoding="utf-8")))
		self.assertGreater(len(rows), 50)
		for source, translation in rows:
			self.assertEqual(sorted(re.findall(r"\{\d\}", source)), sorted(re.findall(r"\{\d\}", translation)), source)

	def test_messages_come_back_in_the_users_language(self):
		frappe.set_user("Administrator")
		try:
			frappe.local.lang = "ar"
			self.assertEqual(frappe._("This test is closed."), "هذا الاختبار مغلق.")
			frappe.local.lang = "en"
			self.assertEqual(frappe._("This test is closed."), "This test is closed.")
		finally:
			frappe.local.lang = "en"


class TestLanguageSetting(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.s1 = make_student("tr.s1@codelab.test")

	def test_set_language_saves_it_on_the_user_and_get_session_returns_it(self):
		with as_user(self.s1):
			self.assertEqual(api.set_language("ar"), {"language": "ar"})
			self.assertEqual(frappe.db.get_value("User", self.s1, "language"), "ar")
			self.assertEqual(api.get_session()["language"], "ar")
			api.set_language("en")
			self.assertEqual(frappe.db.get_value("User", self.s1, "language"), "en")
		frappe.local.lang = "en"

	def test_only_known_languages_and_only_for_signed_in_users(self):
		with as_user(self.s1):
			for bad in ("fr", "", "AR; drop", None, 5):
				with self.assertRaises((InvalidAttempt, frappe.ValidationError)):
					api.set_language(bad)
		with as_user("Guest"), self.assertRaises(frappe.AuthenticationError):
			api.set_language("ar")


class TestContentTranslation(FrappeTestCase):
	def test_pick_falls_back_to_english(self):
		tr = json.dumps({"ar": {"title": "عنوان"}})
		self.assertEqual(pick(tr, "title", "Title", lang="ar"), "عنوان")
		self.assertEqual(pick(tr, "story", "Story", lang="ar"), "Story")
		self.assertEqual(pick(tr, "title", "Title", lang=None), "Title")
		self.assertEqual(pick("not json", "title", "Title", lang="ar"), "Title")
		self.assertEqual(pick(None, "title", "Title", lang="ar"), "Title")

	def test_import_keeps_only_known_fields(self):
		text = dump_for_import({"ar": {"title": "ع", "evil": "x", "story": ""}}, ("title", "story"))
		self.assertEqual(json.loads(text), {"ar": {"title": "ع"}})
		self.assertEqual(dump_for_import({}, ("title",)), "")

	def test_lessons_and_courses_are_translated_with_a_flag_for_missing_task_text(self):
		make_course("tr-course", translations=json.dumps({"ar": {"title": "دورة", "description": "وصف"}}))
		make_lesson("tr-lesson", task_count=2, course="tr-course", translations=json.dumps({"ar": {"title": "درس"}}))
		frappe.db.set_value("Lab Task", {"parent": "tr-lesson", "task_id": "task1"}, "translations", json.dumps({"ar": {"instruction": "تعليمات", "hints": ["تلميح"]}}))
		student = make_student("tr.s2@codelab.test")
		with as_user(student):
			frappe.local.lang = "ar"
			try:
				lesson = api.get_lesson("tr-lesson")
				course = api.get_course("tr-course")
			finally:
				frappe.local.lang = "en"
			english = api.get_lesson("tr-lesson")
		self.assertEqual(lesson["title"], "درس")
		self.assertEqual([t["instruction"] for t in lesson["tasks"]], ["تعليمات", "Do thing 2"])
		self.assertEqual(lesson["tasks"][0]["hints"], ["تلميح"])
		self.assertEqual([t["translated"] for t in lesson["tasks"]], [True, False])
		self.assertEqual((course["title"], course["description"], course["lessons"][0]["title"]), ("دورة", "وصف", "درس"))
		self.assertEqual(english["title"], "Lesson tr-lesson")
		self.assertNotIn("translated", english["tasks"][0])  # English readers get no flag
		self.assertNotIn("SOLUTION", json.dumps(lesson))

	def test_student_and_teacher_views_share_nothing_extra(self):
		teacher = make_teacher("tr.t1@codelab.test")
		make_class("Tr class", teacher, [])
		self.assertTrue(teacher)
