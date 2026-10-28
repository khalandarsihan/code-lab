"""Lab Course, the migration patch that groups lessons by track, and the user-type patch."""

from pathlib import Path

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import constants
from codelab.courses import course_for_track, default_courses, ensure_course
from codelab.install import STUDENT_ROLE, TEACHER_ROLE, ensure_roles
from codelab.patches import create_courses_from_tracks, make_codelab_users_website_users
from codelab.tests.utils import make_course, make_lesson, make_student, make_teacher, make_user, prepare


class CourseTestCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()

	def setUp(self):
		frappe.db.savepoint("course_test")
		self.addCleanup(frappe.db.rollback, save_point="course_test")
		self.addCleanup(frappe.set_user, "Administrator")


class TestCourseDocType(CourseTestCase):
	def test_select_options_match_the_fixed_lists(self):
		meta = frappe.get_meta("Lab Course")
		self.assertEqual(meta.get_field("category").options.split("\n"), list(constants.COURSE_CATEGORIES))
		self.assertEqual(meta.get_field("icon").options.split("\n"), list(constants.COURSE_ICONS))
		self.assertEqual(meta.get_field("accent_color").options.split("\n"), list(constants.COURSE_COLORS))

	def test_built_in_courses_only_use_the_fixed_lists(self):
		for course in default_courses():
			self.assertIn(course["category"], constants.COURSE_CATEGORIES)
			self.assertIn(course["icon"], constants.COURSE_ICONS)
			self.assertIn(course["accent_color"], constants.COURSE_COLORS)

	def test_slug_is_unique_and_checked(self):
		make_course("dup-course")
		with self.assertRaises((frappe.DuplicateEntryError, frappe.UniqueValidationError)):
			frappe.get_doc({"doctype": "Lab Course", "title": "Again", "slug": "dup-course", "icon": "code", "accent_color": "blue", "category": "Python"}).insert()
		with self.assertRaises(frappe.ValidationError):
			make_course("bad_slug")

	def test_icon_and_colour_must_come_from_the_fixed_set(self):
		with self.assertRaises(frappe.ValidationError):
			make_course("odd-icon", icon="unicorn")
		with self.assertRaises(frappe.ValidationError):
			make_course("odd-colour", accent_color="chartreuse")

	def test_a_lesson_made_without_a_course_gets_the_course_of_its_track(self):
		make_lesson("crs-auto-1")
		make_lesson("crs-auto-2")
		self.assertEqual(frappe.db.get_value("Lab Lesson", "crs-auto-1", "course"), "python-basics")
		first, second = (frappe.db.get_value("Lab Lesson", x, "sequence_in_course") for x in ("crs-auto-1", "crs-auto-2"))
		self.assertGreater(second, first)

	def test_teachers_can_read_courses_but_not_edit_them(self):
		teacher = make_teacher("crs.t1@codelab.test")
		make_course("readable")
		self.assertTrue(frappe.has_permission("Lab Course", "read", user=teacher))
		self.assertFalse(frappe.has_permission("Lab Course", "write", user=teacher))

	def test_students_have_no_direct_access_to_courses(self):
		student = make_student("crs.s1@codelab.test")
		self.assertFalse(frappe.has_permission("Lab Course", "read", user=student))


class TestEnsureCourse(CourseTestCase):
	def test_creates_a_missing_course_and_never_changes_an_existing_one(self):
		spec = {**default_courses()[0], "slug": "ensure-me", "title": "Ensure Me"}
		spec.pop("tracks", None)
		self.assertEqual(ensure_course(spec), "ensure-me")
		frappe.db.set_value("Lab Course", "ensure-me", "title", "Renamed by an admin")
		ensure_course(spec)
		self.assertEqual(frappe.db.get_value("Lab Course", "ensure-me", "title"), "Renamed by an admin")

	def test_known_tracks_map_to_the_built_in_courses(self):
		self.assertEqual(course_for_track("python", "Python"), "python-basics")
		self.assertEqual(course_for_track("sql", "SQL"), "sql-fundamentals")
		self.assertEqual(course_for_track("html-css", "HTML/CSS"), "html-css-basics")

	def test_an_unknown_track_becomes_a_course_of_its_own(self):
		self.assertEqual(course_for_track("robotics", "Robotics", 4), "robotics")
		values = frappe.db.get_value("Lab Course", "robotics", ["title", "category", "is_published"], as_dict=True)
		self.assertEqual(values, {"title": "Robotics", "category": "Other", "is_published": 1})


class TestCoursePatch(CourseTestCase):
	"""Simulates a site from before courses: lessons with a track, attempts and progress, no course."""

	def setUp(self):
		super().setUp()
		self.student = make_student("patch.s1@codelab.test")
		self.lessons = ["patch-a", "patch-b", "patch-c"]
		for i, name in enumerate(self.lessons, start=1):
			make_lesson(name, sequence=i)
		# an old site has no course on any lesson
		frappe.db.sql("update `tabLab Lesson` set course = null, sequence_in_course = 0")
		from codelab.api import save_attempt
		from codelab.tests.utils import as_user

		with as_user(self.student):
			save_attempt("patch-a", "task1", "print('hello')", 2, 2, 0, 10)
			save_attempt("patch-b", "task1", "print('hello')", 1, 2, 0, 10)

	def counts(self):
		return {
			"attempts": frappe.db.count("Lab Task Attempt"),
			"progress": frappe.db.count("Lab Task Progress"),
			"tasks": frappe.db.count("Lab Task"),
		}

	def lesson_state(self):
		return {
			x: frappe.db.get_value("Lab Lesson", x, ["course", "sequence_in_course", "track", "title", "modified"], as_dict=True)
			for x in self.lessons
		}

	def test_every_lesson_gets_the_course_of_its_track_in_order(self):
		create_courses_from_tracks.execute()
		state = self.lesson_state()
		self.assertEqual({v.course for v in state.values()}, {"python-basics"})
		order = sorted(self.lessons, key=lambda x: state[x].sequence_in_course)
		self.assertEqual(order, self.lessons)
		self.assertEqual(frappe.db.count("Lab Lesson", {"course": ["is", "not set"]}), 0)

	def test_progress_and_attempts_are_untouched(self):
		before = self.counts()
		progress = frappe.get_all("Lab Task Progress", filters={"student": self.student}, fields=["*"], order_by="lesson")
		create_courses_from_tracks.execute()
		self.assertEqual(self.counts(), before)
		after = frappe.get_all("Lab Task Progress", filters={"student": self.student}, fields=["*"], order_by="lesson")
		self.assertEqual(after, progress)

	def test_it_does_not_change_anything_else_about_the_lessons(self):
		before = self.lesson_state()
		create_courses_from_tracks.execute()
		after = self.lesson_state()
		for name in self.lessons:
			self.assertEqual((after[name].track, after[name].title, after[name].modified), (before[name].track, before[name].title, before[name].modified))

	def test_it_is_idempotent(self):
		create_courses_from_tracks.execute()
		first = self.lesson_state()
		courses = frappe.db.count("Lab Course")
		create_courses_from_tracks.execute()
		create_courses_from_tracks.execute()
		self.assertEqual(self.lesson_state(), first)
		self.assertEqual(frappe.db.count("Lab Course"), courses)

	def test_a_lesson_an_admin_already_assigned_is_left_alone(self):
		make_course("hand-picked")
		frappe.db.set_value("Lab Lesson", "patch-b", {"course": "hand-picked", "sequence_in_course": 7})
		create_courses_from_tracks.execute()
		state = self.lesson_state()
		self.assertEqual((state["patch-b"].course, state["patch-b"].sequence_in_course), ("hand-picked", 7))
		self.assertEqual(state["patch-a"].course, "python-basics")

	def test_new_lessons_continue_the_numbering(self):
		create_courses_from_tracks.execute()
		last = max(v.sequence_in_course for v in self.lesson_state().values())
		make_lesson("patch-d", sequence=4)
		self.assertGreater(frappe.db.get_value("Lab Lesson", "patch-d", "sequence_in_course"), last)

	def test_it_is_registered_for_migrate(self):
		patches = (Path(frappe.get_app_path("codelab")) / "patches.txt").read_text()
		self.assertIn("codelab.patches.create_courses_from_tracks", patches)
		self.assertIn("codelab.patches.make_codelab_users_website_users", patches)


class TestUserTypePatch(CourseTestCase):
	def test_roles_have_no_desk_access_and_a_home_page(self):
		ensure_roles()
		for role in (STUDENT_ROLE, TEACHER_ROLE):
			values = frappe.db.get_value("Role", role, ["desk_access", "home_page"], as_dict=True)
			self.assertEqual(values, {"desk_access": 0, "home_page": "codelab"})

	def test_role_home_page_hook_covers_both_roles(self):
		hook = frappe.get_hooks("role_home_page", app_name="codelab")
		self.assertEqual(hook.get(STUDENT_ROLE), ["codelab"])
		self.assertEqual(hook.get(TEACHER_ROLE), ["codelab"])

	def test_students_and_teachers_become_website_users(self):
		teacher = make_teacher("ut.t1@codelab.test")
		student = make_student("ut.s1@codelab.test")
		for user in (teacher, student):
			frappe.db.set_value("User", user, "user_type", "System User")
		make_codelab_users_website_users.execute()
		for user in (teacher, student):
			self.assertEqual(frappe.db.get_value("User", user, "user_type"), "Website User")
		make_codelab_users_website_users.execute()  # idempotent
		self.assertEqual(frappe.db.get_value("User", teacher, "user_type"), "Website User")

	def test_a_teacher_who_is_also_an_admin_keeps_the_desk(self):
		both = make_user("ut.both@codelab.test", roles=[TEACHER_ROLE, "System Manager"])
		make_codelab_users_website_users.execute()
		self.assertEqual(frappe.db.get_value("User", both, "user_type"), "System User")

	def test_new_users_with_only_codelab_roles_are_website_users(self):
		self.assertEqual(frappe.db.get_value("User", make_student("ut.s2@codelab.test"), "user_type"), "Website User")
		self.assertEqual(frappe.db.get_value("User", make_teacher("ut.t2@codelab.test"), "user_type"), "Website User")


class TestLearningPaths(CourseTestCase):
	"""Needs a site (not run in the pure-Python step). The path rules themselves are tested in test_paths.py."""

	def test_path_fields_are_stored_and_checked(self):
		make_course("lp-beginner", learning_path="lp-demo", path_level="beginner")
		make_course("lp-middle", learning_path="lp-demo", path_level="intermediate", recommended_prerequisite="lp-beginner")
		self.assertEqual(frappe.db.get_value("Lab Course", "lp-middle", "recommended_prerequisite"), "lp-beginner")
		with self.assertRaises(frappe.ValidationError):  # two beginner courses on one path
			make_course("lp-twin", learning_path="lp-demo", path_level="beginner")
		with self.assertRaises(frappe.ValidationError):  # a level without a path
			make_course("lp-nopath", path_level="beginner")
		with self.assertRaises(frappe.ValidationError):  # a prerequisite must be a lower level
			make_course("lp-bad", learning_path="lp-demo", path_level="beginner", recommended_prerequisite="lp-middle")

	def test_attaching_an_existing_built_in_course_is_metadata_only_and_keeps_an_admin_choice(self):
		ensure_course(next(c for c in default_courses() if c["slug"] == "python-basics"))  # make sure it exists
		frappe.db.set_value("Lab Course", "python-basics", {"learning_path": None, "path_level": None})
		make_lesson("lp-keep-lesson")
		before = frappe.db.get_value("Lab Lesson", "lp-keep-lesson", ["course", "sequence_in_course"])
		built_in = next(c for c in default_courses() if c["slug"] == "python-basics")
		ensure_course(built_in)
		self.assertEqual(frappe.db.get_value("Lab Course", "python-basics", ["learning_path", "path_level"]), ("python", "beginner"))
		self.assertEqual(frappe.db.get_value("Lab Lesson", "lp-keep-lesson", ["course", "sequence_in_course"]), before)
		frappe.db.set_value("Lab Course", "python-basics", "path_level", "intermediate")
		ensure_course(built_in)  # a path that is already set is left alone
		self.assertEqual(frappe.db.get_value("Lab Course", "python-basics", "path_level"), "intermediate")
