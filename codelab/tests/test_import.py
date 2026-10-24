import json
import shutil
import tempfile
from pathlib import Path

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.importer import import_lessons, lesson_dir
from codelab.tests.utils import as_user, make_student, prepare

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


class TestImport(FrappeTestCase):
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
				self.assertEqual(json.loads(row.tests), task["tests"])
				self.assertEqual(json.loads(row.hints), task["hints"])
		student = make_student("imp.real@codelab.test")
		with as_user(student):
			sql = api.get_lesson("sql-insert-update-delete")
			web = api.get_lesson("web-my-school")
			py = api.get_lesson("py-loops")
		self.assertEqual(sql["database"], "cricket")
		self.assertEqual(set(web["starter"]), {"html", "css", "js"})
		self.assertNotIn("solution", json.dumps([sql, web, py]))
		self.assertEqual(import_lessons(str(REPO_LESSONS))["updated"], [])  # idempotent on the real data

	def test_default_location_is_found(self):
		self.assertTrue(any(lesson_dir().glob("*.json")))
