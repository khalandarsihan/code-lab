import json
import shutil
import tempfile
from pathlib import Path

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.courses import default_courses
from codelab.importer import import_lessons, lesson_dir
from codelab.tests.utils import as_user, make_course, make_student, make_teacher, prepare

REPO_LESSONS = Path(frappe.get_app_path("codelab")).parent / "frontend" / "src" / "lessons"


def lesson_json(lesson_id="imp-one", **extra):
	data = {
		"id": lesson_id,
		"track": "Import Test",
		"runtime": "python",
		"title": "Imported",
		"grade": 6,
		"story": "Story",
		"starter": "# go\n",
		"tasks": [
			{
				"id": "a",
				"instruction": "Print hi",
				"hints": ["h1"],
				"solution": "print('hi')\n",
				"tests": [{"label": "prints", "stdoutIncludes": "hi"}],
			},
			{
				"id": "b",
				"instruction": "Print bye",
				"hints": [],
				"solution": "print('bye')\n",
				"tests": [{"label": "prints", "stdoutIncludes": "bye"}, {"label": "uses print", "sourceIncludes": "print("}],
			},
		],
	}
	data.update(extra)
	return data


class ImportTestCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()

	def setUp(self):
		frappe.db.savepoint("import_test")
		self.addCleanup(frappe.db.rollback, save_point="import_test")
		self.dir = Path(tempfile.mkdtemp())
		self.addCleanup(shutil.rmtree, self.dir, True)
		# Start from a clean slate: no imported lessons from earlier runs.
		for name in frappe.get_all("Lab Lesson", filters={"imported": 1}, pluck="name"):
			if not frappe.db.exists("Lab Task Attempt", {"lesson": name}) and not frappe.db.exists("Lab Task Progress", {"lesson": name}):
				frappe.delete_doc("Lab Lesson", name, force=1, ignore_permissions=True)

	def write(self, name, data):
		(self.dir / f"{name}.json").write_text(json.dumps(data))

	def run_import(self):
		return import_lessons(str(self.dir))


class TestImport(ImportTestCase):

	def test_creates_tracks_lessons_and_tasks(self):
		self.write("01", lesson_json())
		result = self.run_import()
		self.assertEqual(result["created"], ["imp-one"])
		lesson = frappe.get_doc("Lab Lesson", "imp-one")
		self.assertEqual((lesson.track, lesson.runtime, lesson.is_published, lesson.imported), ("import-test", "python", 1, 1))
		self.assertEqual([t.task_id for t in lesson.tasks], ["a", "b"])
		self.assertEqual(json.loads(lesson.tasks[1].tests)[1]["sourceIncludes"], "print(")
		self.assertEqual(lesson.tasks[0].solution, "print('hi')\n")

	def test_running_twice_changes_nothing(self):
		self.write("01", lesson_json())
		self.run_import()
		modified = frappe.db.get_value("Lab Lesson", "imp-one", "modified")
		second = self.run_import()
		self.assertEqual((second["created"], second["updated"]), ([], []))
		self.assertIn("imp-one", second["unchanged"])
		self.assertEqual(frappe.db.get_value("Lab Lesson", "imp-one", "modified"), modified)
		self.assertEqual(frappe.db.count("Lab Lesson", {"lesson_id": "imp-one"}), 1)

	def test_update_keeps_attempts_and_progress(self):
		self.write("01", lesson_json())
		self.run_import()
		student = make_student("imp.s1@codelab.test")
		with as_user(student):
			api.save_attempt("imp-one", "a", "print('hi')", 1, 1)

		changed = lesson_json(title="Imported v2")
		changed["tasks"][0]["instruction"] = "Print hi, politely"
		changed["tasks"].append({"id": "c", "instruction": "New", "hints": [], "solution": "x", "tests": [{"label": "t", "sourceIncludes": "x"}]})
		self.write("01", changed)
		result = self.run_import()
		self.assertEqual(result["updated"], ["imp-one"])
		lesson = frappe.get_doc("Lab Lesson", "imp-one")
		self.assertEqual(lesson.title, "Imported v2")
		self.assertEqual([t.task_id for t in lesson.tasks], ["a", "b", "c"])
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"lesson": "imp-one"}), 1)
		self.assertEqual(frappe.db.get_value("Lab Task Progress", {"student": student, "lesson": "imp-one"}, "status"), "Completed")

	def test_import_does_not_republish_what_an_admin_unpublished(self):
		self.write("01", lesson_json())
		self.run_import()
		frappe.db.set_value("Lab Lesson", "imp-one", "is_published", 0)
		self.write("01", lesson_json(title="Changed"))
		self.run_import()
		self.assertEqual(frappe.db.get_value("Lab Lesson", "imp-one", ["title", "is_published"], as_dict=True), {"title": "Changed", "is_published": 0})

	def test_missing_lesson_is_removed_only_without_attempts(self):
		self.write("01", lesson_json("imp-keep"))
		self.write("02", lesson_json("imp-drop"))
		self.run_import()
		student = make_student("imp.s2@codelab.test")
		with as_user(student):
			api.save_attempt("imp-keep", "a", "x", 0, 1)

		(self.dir / "01.json").unlink()
		(self.dir / "02.json").unlink()
		self.write("03", lesson_json("imp-other"))
		result = self.run_import()
		# (a site that already has real imported lessons reports those too: look only at ours)
		ours = lambda ids: [i for i in ids if i.startswith("imp-")]  # noqa: E731
		self.assertEqual(ours(result["removed"]), ["imp-drop"])
		self.assertEqual(ours(result["kept_with_attempts"]), ["imp-keep"])
		self.assertFalse(frappe.db.exists("Lab Lesson", "imp-drop"))
		self.assertTrue(frappe.db.exists("Lab Lesson", "imp-keep"))
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"lesson": "imp-keep"}), 1)

	def test_hand_made_lessons_are_never_removed(self):
		from codelab.tests.utils import make_lesson

		make_lesson("imp-manual")
		self.write("01", lesson_json())
		result = self.run_import()
		self.assertNotIn("imp-manual", result["removed"])
		self.assertTrue(frappe.db.exists("Lab Lesson", "imp-manual"))

	def test_a_bad_file_rolls_back_everything(self):
		self.write("01", lesson_json("imp-good"))
		bad = lesson_json("imp-bad")
		bad["tasks"][0]["tests"] = []
		self.write("02", bad)
		self.assertRaises(frappe.ValidationError, self.run_import)
		self.assertFalse(frappe.db.exists("Lab Lesson", "imp-good"))
		self.assertFalse(frappe.db.exists("Lab Lesson", "imp-bad"))

	def test_duplicate_ids_and_broken_json_are_refused(self):
		self.write("01", lesson_json("same"))
		self.write("02", lesson_json("same"))
		self.assertRaises(frappe.ValidationError, self.run_import)
		(self.dir / "02.json").write_text("{ nope")
		self.assertRaises(frappe.ValidationError, self.run_import)

	def test_track_and_lesson_order_follow_the_files(self):
		self.write("01", lesson_json("imp-z", track="Zed"))
		self.write("02", lesson_json("imp-a", track="Alpha"))
		self.write("03", lesson_json("imp-z2", track="Zed"))
		self.run_import()
		self.assertEqual(frappe.db.get_value("Lab Track", "zed", "sequence"), 1)
		self.assertEqual(frappe.db.get_value("Lab Track", "alpha", "sequence"), 2)
		self.assertEqual([frappe.db.get_value("Lab Lesson", x, "sequence") for x in ("imp-z", "imp-z2", "imp-a")], [1, 2, 1])

	def test_the_real_lesson_files_import_with_solutions_kept_server_side(self):
		self.assertTrue(REPO_LESSONS.is_dir())
		files = sorted(REPO_LESSONS.glob("*.json"))
		result = import_lessons(str(REPO_LESSONS))
		self.assertEqual(len(result["created"]) + len(result["updated"]) + len(result["unchanged"]), len(files))
		for f in files:
			source = json.loads(f.read_text())
			doc = frappe.get_doc("Lab Lesson", source["id"])
			self.assertEqual(doc.runtime, source["runtime"])
			self.assertEqual(len(doc.tasks), len(source["tasks"]))
			for row, task in zip(doc.tasks, source["tasks"], strict=True):
				self.assertEqual(json.loads(row.tests), task.get("tests", []))
				self.assertEqual(json.loads(row.hints), task["hints"])
				self.assertEqual(row.task_type, task.get("type", "code"))
				if task.get("type", "code") != "code":
					self.assertEqual(json.loads(row.spec), task["spec"])
					self.assertEqual(json.loads(row.solution), task["solution"])
		student = make_student("imp.real@codelab.test")
		with as_user(student):
			sql = api.get_lesson("sql-insert-update-delete")
			web = api.get_lesson("web-my-school")
			py = api.get_lesson("py-loops")
		self.assertEqual(sql["database"], "cricket")
		self.assertEqual(set(web["starter"]), {"html", "css", "js"})
		self.assertNotIn("solution", json.dumps([sql, web, py]))
		self.assertEqual(import_lessons(str(REPO_LESSONS))["updated"], [])  # idempotent on the real data

	def test_the_real_activity_lessons_send_students_no_secrets(self):
		"""Every reason, explanation, feedback text, accepted blank answer and goal label of every real activity lesson stays on the server."""
		student = make_student("imp.secret@codelab.test")
		import_lessons(str(REPO_LESSONS))
		checked = 0
		for f in sorted(REPO_LESSONS.glob("*.json")):
			source = json.loads(f.read_text())
			for task in source["tasks"]:
				kind = task.get("type", "code")
				if kind == "code":
					continue
				spec = task["spec"]
				secrets = []
				if kind == "mcq":
					secrets = [spec["explanation"]]
				elif kind == "hotspot":
					secrets = [x["reason"] for x in spec["segments"] if x.get("reason")]
				elif kind == "scenario":
					secrets = [c["feedback"] for n in spec["nodes"].values() for c in n.get("choices", [])]
				elif kind == "fillblanks":
					secrets = [a for b in spec["blanks"].values() if not b.get("options") for a in b["answers"]]
				elif kind in ("fileexplorer", "spreadsheet"):
					secrets = [g["label"] for g in spec["goals"]]
				with as_user(student):
					sent = json.dumps(api.get_lesson(source["id"]), ensure_ascii=False)
				for secret in secrets:
					if len(secret) >= 10:
						self.assertNotIn(secret, sent, f"{source['id']}/{task['id']}")
				self.assertNotIn('"solution"', sent)
				checked += 1
		self.assertGreaterEqual(checked, 1)

	def test_default_location_is_found(self):
		self.assertTrue(any(lesson_dir().glob("*.json")))


class TestImportCourses(ImportTestCase):
	"""The "course" field of a lesson file, and the track as the fallback."""

	def test_explicit_course_is_used_and_numbered_in_file_order(self):
		self.write("01", lesson_json("imp-c1", course="python-basics"))
		self.write("02", lesson_json("imp-c2", course="python-basics"))
		self.write("03", lesson_json("imp-c3", course="sql-fundamentals", track="SQL"))
		result = self.run_import()
		self.assertEqual(result["courses"], ["python-basics", "sql-fundamentals"])
		got = {x: frappe.db.get_value("Lab Lesson", x, ["course", "sequence_in_course"], as_dict=True) for x in ("imp-c1", "imp-c2", "imp-c3")}
		self.assertEqual(got["imp-c1"], {"course": "python-basics", "sequence_in_course": 1})
		self.assertEqual(got["imp-c2"], {"course": "python-basics", "sequence_in_course": 2})
		self.assertEqual(got["imp-c3"], {"course": "sql-fundamentals", "sequence_in_course": 1})

	def test_track_is_the_fallback(self):
		self.write("01", lesson_json("imp-t1", track="Python"))
		self.write("02", lesson_json("imp-t2", track="HTML/CSS"))
		self.write("03", lesson_json("imp-t3", track="Import Test"))
		self.run_import()
		self.assertEqual(frappe.db.get_value("Lab Lesson", "imp-t1", "course"), "python-basics")
		self.assertEqual(frappe.db.get_value("Lab Lesson", "imp-t2", "course"), "html-css-basics")
		# a track nobody mapped becomes a course of the same name
		self.assertEqual(frappe.db.get_value("Lab Lesson", "imp-t3", "course"), "import-test")
		self.assertEqual(frappe.db.get_value("Lab Course", "import-test", "title"), "Import Test")

	def test_a_course_made_in_the_desk_can_be_named(self):
		make_course("imp-desk-course")
		self.write("01", lesson_json("imp-d1", course="imp-desk-course"))
		self.run_import()
		self.assertEqual(frappe.db.get_value("Lab Lesson", "imp-d1", "course"), "imp-desk-course")

	def test_an_unknown_course_stops_the_whole_import(self):
		self.write("01", lesson_json("imp-ok"))
		self.write("02", lesson_json("imp-no", course="no-such-course"))
		self.assertRaises(frappe.ValidationError, self.run_import)
		self.assertFalse(frappe.db.exists("Lab Lesson", "imp-ok"))

	def test_a_course_that_is_not_a_slug_is_refused(self):
		for bad in ("Python Basics", 3, "", ["python-basics"]):
			self.write("01", lesson_json("imp-bad", course=bad))
			self.assertRaises(frappe.ValidationError, self.run_import)

	def test_running_twice_changes_nothing_with_courses(self):
		self.write("01", lesson_json("imp-s1", course="python-basics"))
		self.write("02", lesson_json("imp-s2"))
		self.run_import()
		modified = frappe.db.get_value("Lab Lesson", "imp-s1", "modified")
		second = self.run_import()
		self.assertEqual((second["created"], second["updated"]), ([], []))
		self.assertEqual(frappe.db.get_value("Lab Lesson", "imp-s1", "modified"), modified)

	def test_changing_the_course_in_the_file_moves_the_lesson(self):
		self.write("01", lesson_json("imp-m1", course="python-basics"))
		self.run_import()
		self.write("01", lesson_json("imp-m1", course="html-css-basics"))
		self.assertEqual(self.run_import()["updated"], ["imp-m1"])
		self.assertEqual(frappe.db.get_value("Lab Lesson", "imp-m1", "course"), "html-css-basics")

	def test_a_course_chosen_by_an_admin_survives_when_the_file_names_none(self):
		make_course("imp-admin-choice")
		self.write("01", lesson_json("imp-a1"))
		self.run_import()
		frappe.db.set_value("Lab Lesson", "imp-a1", {"course": "imp-admin-choice", "sequence_in_course": 5})
		result = self.run_import()
		self.assertIn("imp-a1", result["unchanged"])
		self.assertEqual(
			frappe.db.get_value("Lab Lesson", "imp-a1", ["course", "sequence_in_course"], as_dict=True),
			{"course": "imp-admin-choice", "sequence_in_course": 5},
		)

	def test_the_import_never_overwrites_an_existing_course(self):
		self.write("01", lesson_json("imp-o1", course="python-basics"))
		self.run_import()
		frappe.db.set_value("Lab Course", "python-basics", "title", "Our Python")
		self.write("01", lesson_json("imp-o1", course="python-basics", title="New title"))
		self.run_import()
		self.assertEqual(frappe.db.get_value("Lab Course", "python-basics", "title"), "Our Python")

	def test_attempts_survive_a_move_to_another_course(self):
		self.write("01", lesson_json("imp-k1", course="python-basics"))
		self.run_import()
		student = make_student("imp.course.s1@codelab.test")
		with as_user(student):
			api.save_attempt("imp-k1", "a", "print('hi')", 1, 1)
		self.write("01", lesson_json("imp-k1", course="html-css-basics"))
		self.run_import()
		self.assertEqual(frappe.db.count("Lab Task Attempt", {"lesson": "imp-k1", "student": student}), 1)
		self.assertEqual(frappe.db.get_value("Lab Task Progress", {"student": student, "lesson": "imp-k1"}, "status"), "Completed")

	def test_every_real_lesson_file_resolves_to_a_built_in_course(self):
		import_lessons(str(REPO_LESSONS))
		built_in = {c["slug"] for c in default_courses()}
		for f in sorted(REPO_LESSONS.glob("*.json")):
			source = json.loads(f.read_text())
			self.assertIn(frappe.db.get_value("Lab Lesson", source["id"], "course"), built_in, f.name)


class TestLiteracyCourses(FrappeTestCase):
	"""The two literacy courses load through the normal importer, with their metadata, and the API shows it."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.student = make_student("lit.s1@codelab.test")
		cls.teacher = make_teacher("lit.t1@codelab.test")
		import_lessons(str(REPO_LESSONS))

	def test_both_courses_exist_with_the_right_look_and_band(self):
		basics = frappe.get_doc("Lab Course", "computer-basics")
		cyber = frappe.get_doc("Lab Course", "cyber-safety")
		self.assertEqual((basics.category, basics.grade_band, basics.icon, basics.accent_color), ("Computer Basics", "Grades 4-6", "cpu", "green"))
		self.assertEqual((cyber.category, cyber.grade_band, cyber.icon, cyber.accent_color), ("Cyber Safety", "Grades 6-10", "globe", "purple"))
		self.assertIn("أساسيات", json.loads(basics.translations)["ar"]["title"])

	def test_lesson_counts_and_task_counts(self):
		for course, lessons in (("computer-basics", 6), ("cyber-safety", 7)):
			ids = frappe.get_all("Lab Lesson", filters={"course": course}, pluck="name", order_by="sequence_in_course asc")
			self.assertEqual(len(ids), lessons, course)
			for lesson in ids:
				count = frappe.db.count("Lab Task", {"parent": lesson})
				self.assertTrue(3 <= count <= 5, f"{lesson} has {count} tasks")
				self.assertEqual(frappe.db.get_value("Lab Lesson", lesson, "runtime"), "activity")

	def test_the_cyberbullying_lesson_is_flagged_and_carries_the_support_note(self):
		flagged = frappe.get_all("Lab Lesson", filters={"teacher_review_recommended": 1}, pluck="name")
		self.assertEqual(flagged, ["cs-05-kindness-online-and-cyberbullying"])
		with as_user(self.student):
			lesson = api.get_lesson("cs-05-kindness-online-and-cyberbullying")
			plain = api.get_lesson("cs-01-strong-passwords")
			course = api.get_course("cyber-safety")
		self.assertIn("trusted adult", lesson["support_note"])
		self.assertTrue(lesson["teacher_review_recommended"])
		self.assertNotIn("support_note", plain)
		self.assertEqual([x["id"] for x in course["lessons"] if x["teacher_review_recommended"]], ["cs-05-kindness-online-and-cyberbullying"])
		self.assertEqual(len(course["lessons"]), 7)

	def test_the_support_note_follows_the_users_language(self):
		with as_user(self.student):
			try:
				frappe.local.lang = "ar"
				lesson = api.get_lesson("cs-05-kindness-online-and-cyberbullying")
			finally:
				frappe.local.lang = "en"
		self.assertIn("شخص بالغ", lesson["support_note"])

	def test_every_cyber_lesson_has_an_english_and_an_arabic_parent_tip_sheet(self):
		sheets = Path(REPO_LESSONS).parents[2] / "docs" / "parent-tip-sheets"
		for lesson in frappe.get_all("Lab Lesson", filters={"course": "cyber-safety"}, pluck="name"):
			for suffix in (".md", ".ar.md"):
				text = (sheets / f"{lesson}{suffix}").read_text(encoding="utf-8")
				self.assertTrue(text.startswith("# "), lesson)
				self.assertLess(len(text.split()), 330, f"{lesson}{suffix} must fit one page")

	def test_no_real_links_brands_or_numbers_in_what_students_read(self):
		import re

		brands = re.compile(r"\b(google|facebook|instagram|whatsapp|tiktok|youtube|paypal|amazon|microsoft|netflix|snapchat|twitter|telegram|gmail|roblox|minecraft|fortnite)\b", re.I)
		for lesson in frappe.get_all("Lab Lesson", filters={"course": ["in", ["computer-basics", "cyber-safety"]]}, pluck="name"):
			with as_user(self.student):
				text = json.dumps(api.get_lesson(lesson), ensure_ascii=False)
			self.assertNotRegex(text, r"https?://|www\.", lesson)
			self.assertIsNone(brands.search(text), lesson)
			self.assertNotRegex(text, r"\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d", lesson)  # no phone-number-like runs of digits


class TestCurriculumMetadata(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.student = make_student("cur.s1@codelab.test")
		cls.teacher = make_teacher("cur.t1@codelab.test")
		import_lessons(str(REPO_LESSONS))

	def test_tags_and_objectives_are_stored_and_sent(self):
		with as_user(self.student):
			course = api.get_course("computer-basics")
			lesson = api.get_lesson("cb-01-parts-of-a-computer")
			plain = api.get_course("python-basics")
		self.assertTrue(course["curriculum_tags"])
		self.assertTrue(all(t.startswith("Topics related to ") for t in course["curriculum_tags"]))
		self.assertIn("Name the main parts of a computer and say what each one does", course["learning_objectives"])
		self.assertEqual(course["lessons"][0]["learning_objectives"], lesson["learning_objectives"])
		self.assertEqual((plain["curriculum_tags"], plain["learning_objectives"]), ([], []))
		self.assertEqual(api.get_courses.__name__, "get_courses")

	def test_every_real_tag_uses_the_cautious_wording(self):
		for field in ("curriculum_tags",):
			for table in ("Lab Course", "Lab Lesson"):
				for text in frappe.get_all(table, filters={field: ["is", "set"]}, pluck=field):
					for tag in json.loads(text):
						self.assertTrue(tag.startswith("Topics related to "), tag)

	def test_importing_again_changes_nothing_and_an_admin_edit_survives(self):
		self.assertEqual(import_lessons(str(REPO_LESSONS))["updated"], [])
		frappe.db.set_value("Lab Course", "computer-basics", "curriculum_tags", json.dumps(["Topics related to my school"]))
		import_lessons(str(REPO_LESSONS))
		self.assertEqual(json.loads(frappe.db.get_value("Lab Course", "computer-basics", "curriculum_tags")), ["Topics related to my school"])
		frappe.db.set_value("Lab Course", "computer-basics", "learning_objectives", "")
		import_lessons(str(REPO_LESSONS))  # an empty field is filled again, everything else stays
		self.assertTrue(frappe.db.get_value("Lab Course", "computer-basics", "learning_objectives"))

	def test_the_test_builder_course_picker_lists_both_new_courses(self):
		from codelab.assess import teacher

		with as_user(self.teacher):
			courses = {c["slug"]: c for c in teacher.browse_course_tasks()}
		for slug, lessons in (("computer-basics", 6), ("cyber-safety", 7)):
			self.assertEqual(len(courses[slug]["lessons"]), lessons)
			kinds = {t["task_type"] for lesson in courses[slug]["lessons"] for t in lesson["tasks"]}
			self.assertTrue(kinds - {"code"})
