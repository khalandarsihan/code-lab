"""Certificates on a real site: eligibility, Drafts, immutability, permissions on the DocType layer, and the seeded organisations."""

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab.certificates import ids, service
from codelab.certificates.seed import ensure_organisations
from codelab.tests.utils import (
	TEST_SIGNING_KEY,
	as_user,
	complete_course,
	final_test_items,
	make_class,
	make_course,
	make_lesson,
	make_organisation,
	make_student,
	make_teacher,
	make_test,
	prepare,
	reset_save_rate_limit,
	set_signing_key,
	take_final_test,
)

COURSE = "cert-course"


class CertificateCase(FrappeTestCase):
	"""A course with one lesson of two tasks and a 20-mark final test of multiple-choice questions."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.org = make_organisation()
		cls.other_org = make_organisation("Other Academy", accent_primary="#5A4E93", accent_secondary="#EAB12B")
		cls.t1 = make_teacher("ce.t1@codelab.test")
		cls.t2 = make_teacher("ce.t2@codelab.test")
		cls.manager = make_student("ce.manager@codelab.test")
		cls.students = [make_student(f"ce.s{i}@codelab.test") for i in range(1, 6)]

	def setUp(self):
		# every test starts from the same state: class-level fixtures only (the test transaction is shared by a class)
		frappe.db.savepoint("certificate_case")
		self.addCleanup(frappe.db.rollback, save_point="certificate_case")
		reset_save_rate_limit()
		set_signing_key()
		make_course(COURSE, title="Cert Course", category="Python")
		self.lesson = make_lesson("cert-lesson", course=COURSE, task_count=2)
		self.class1 = make_class("Ce class 1", self.t1, self.students[:4])
		frappe.db.set_value("Lab Class", self.class1, "issuing_organisation", self.org)
		self.test = make_test(self.t1, [self.class1], items=final_test_items(20), course=COURSE, release="Manual", duration=30)
		self.enable()

	def enable(self, **changes):
		values = {"certificate_enabled": 1, "final_test": self.test.name, "certificate_pass_percentage": 50, **changes}
		for key, value in values.items():
			frappe.db.set_value("Lab Course", COURSE, key, value)

	def certificate(self, student):
		return frappe.db.get_value("Lab Certificate", {"student": student, "course": COURSE}, "*", as_dict=True)

	def finish(self, student, correct=20, tasks=True):
		if tasks:
			complete_course(student, [self.lesson])
		return take_final_test(student, self.test, correct)


class TestEligibility(CertificateCase):
	def test_all_conditions_met_makes_one_draft_with_a_valid_id(self):
		self.finish(self.students[0], correct=18)
		cert = self.certificate(self.students[0])
		self.assertEqual(cert.status, "Draft")
		self.assertEqual((cert.marks_obtained, cert.marks_total, cert.percentage, cert.band), (18, 20, 90, "Distinction"))
		self.assertEqual((cert.course, cert.lab_class, cert.organisation, cert.grade_label), (COURSE, self.class1, self.org, "Grade 6"))
		self.assertEqual(cert.full_name, "ce.s1")
		self.assertEqual(cert.revision, 1)
		self.assertTrue(ids.is_valid(cert.certificate_id, TEST_SIGNING_KEY))
		self.assertIsNotNone(cert.completion_date)
		self.assertIsNone(cert.pdf_file)

	def test_a_task_not_passed_means_no_certificate(self):
		self.finish(self.students[0], tasks=False)
		complete_course(self.students[0], [self.lesson], status="In progress")
		service.catch_up()
		self.assertIsNone(self.certificate(self.students[0]))

	def test_one_task_missing_of_two(self):
		student = self.students[0]
		first = frappe.get_all("Lab Task", filters={"parent": self.lesson, "parenttype": "Lab Lesson"}, pluck="task_id")[0]
		frappe.get_doc({"doctype": "Lab Task Progress", "student": student, "lesson": self.lesson, "task_id": first, "status": "Completed", "attempts": 1}).insert(ignore_permissions=True)
		take_final_test(student, self.test, 20)
		service.catch_up()
		self.assertIsNone(self.certificate(student))
		ev = service.evaluate(service.course_row(COURSE), student)
		self.assertEqual((ev.tasks_passed, ev.tasks_total, ev.missing), (1, 2, ["tasks_incomplete"]))

	def test_the_last_task_passed_after_the_test_is_caught_by_the_catch_up_job(self):
		student = self.students[0]
		take_final_test(student, self.test, 20)
		self.assertIsNone(self.certificate(student))
		complete_course(student, [self.lesson])
		self.assertEqual(service.catch_up(), 1)
		self.assertEqual(self.certificate(student).status, "Draft")
		self.assertEqual(service.catch_up(), 0)

	def test_the_final_test_must_be_marked(self):
		student = self.students[0]
		complete_course(student, [self.lesson])
		# a test with a code item stays in "Marking" (there is no marker here)
		make_lesson("cert-code-lesson")
		code_test = make_test(self.t1, [self.class1], course=COURSE, release="Manual")
		self.enable(final_test=code_test.name)
		from codelab.tests.utils import item_names

		ids_ = item_names(code_test)
		with as_user(student):
			attempt = api.start_test(code_test.name)["attempt"]
			api.save_answer(attempt, ids_[1], "1")
			api.save_answer(attempt, ids_[2], "print('x')")
			api.submit_test(attempt)
		self.assertEqual(frappe.db.get_value("Lab Test Attempt", attempt, "status"), "Marking")
		service.catch_up()
		self.assertIsNone(self.certificate(student))
		self.assertEqual(service.evaluate(service.course_row(COURSE), student).missing, ["not_marked"])

	def test_a_teacher_override_is_the_final_score_and_makes_the_certificate(self):
		student = self.students[0]
		complete_course(student, [self.lesson])
		make_lesson("cert-code-lesson")
		code_test = make_test(self.t1, [self.class1], course=COURSE, release="Manual")
		self.enable(final_test=code_test.name)
		from codelab.tests.utils import item_names

		ids_ = item_names(code_test)
		with as_user(student):
			attempt = api.start_test(code_test.name)["attempt"]
			api.save_answer(attempt, ids_[1], "1")
			api.save_answer(attempt, ids_[2], "print('x')")
			api.submit_test(attempt)
		self.assertIsNone(self.certificate(student))
		answer = frappe.db.get_value("Lab Test Answer", {"parent": attempt, "item": ids_[2]}, "name")
		with as_user(self.t1):
			api.override_score(answer, 3, "Correct by hand")
		cert = self.certificate(student)
		self.assertEqual((cert.status, cert.marks_obtained, cert.marks_total, cert.band), ("Draft", 5, 5, "Distinction"))

	def test_the_pass_percentage_is_inclusive(self):
		self.enable(certificate_pass_percentage=60)
		self.finish(self.students[0], correct=11)  # 55 per cent
		self.assertIsNone(self.certificate(self.students[0]))
		self.finish(self.students[1], correct=12)  # exactly 60
		self.assertEqual(self.certificate(self.students[1]).band, "Pass")

	def test_bands_follow_the_settings_at_the_exact_thresholds(self):
		cases = [(self.students[0], 17, "Distinction"), (self.students[1], 14, "Merit"), (self.students[2], 13, "Pass")]
		for student, correct, band in cases:
			self.finish(student, correct=correct)
			self.assertEqual(self.certificate(student).band, band, correct)
		settings = frappe.get_doc("Lab Certificate Settings")
		settings.distinction_percentage = 65
		settings.merit_percentage = 60
		settings.save(ignore_permissions=True)
		try:
			self.finish(self.students[3], correct=13)
			self.assertEqual(self.certificate(self.students[3]).band, "Distinction")
		finally:
			settings.distinction_percentage = 85
			settings.merit_percentage = 70
			settings.save(ignore_permissions=True)

	def test_courses_without_a_final_test_or_with_certificates_off_never_issue(self):
		student = self.students[0]
		self.finish(student)
		frappe.db.sql("delete from `tabLab Certificate` where course = %s", COURSE)
		self.enable(certificate_enabled=0)
		self.assertEqual(service.catch_up(), 0)
		self.assertIsNone(service.sync_student_course(student, COURSE))
		self.enable(certificate_enabled=1, final_test=None)
		self.assertIsNone(service.sync_student_course(student, COURSE))
		self.assertEqual(service.evaluate(service.course_row(COURSE), student).missing, ["no_final_test"])
		self.assertIsNone(self.certificate(student))

	def test_a_class_without_an_organisation_gets_no_draft_until_it_has_one(self):
		frappe.db.set_value("Lab Class", self.class1, "issuing_organisation", None)
		self.finish(self.students[0])
		self.assertIsNone(self.certificate(self.students[0]))
		self.assertEqual(service.evaluate(service.course_row(COURSE), self.students[0]).missing, ["no_organisation"])
		frappe.db.set_value("Lab Class", self.class1, "issuing_organisation", self.other_org)
		service.catch_up()
		self.assertEqual(self.certificate(self.students[0]).organisation, self.other_org)

	def test_without_a_signing_key_no_draft_is_made_and_it_comes_later(self):
		frappe.conf.codelab_certificate_key = None
		self.finish(self.students[0])
		self.assertIsNone(self.certificate(self.students[0]))
		with self.assertRaises(service.SigningKeyMissing):
			service.new_certificate_id()
		set_signing_key()
		service.catch_up()
		self.assertEqual(self.certificate(self.students[0]).status, "Draft")

	def test_a_key_that_is_too_short_is_not_a_key(self):
		frappe.conf.codelab_certificate_key = "short"
		self.assertIsNone(service.signing_key())


class TestDrafts(CertificateCase):
	def test_never_duplicated(self):
		student = self.students[0]
		self.finish(student)
		for _ in range(3):
			service.sync_student_course(student, COURSE)
			service.catch_up()
		self.assertEqual(frappe.db.count("Lab Certificate", {"student": student, "course": COURSE}), 1)

	def test_the_database_itself_refuses_a_second_certificate(self):
		student = self.students[0]
		self.finish(student)
		first = self.certificate(student)
		with self.assertRaises(frappe.UniqueValidationError):
			frappe.get_doc(
				{**{k: first[k] for k in ("student", "full_name", "course", "organisation")}, "doctype": "Lab Certificate", "certificate_id": "CL-2026-999999-AAAA", "status": "Draft"}
			).insert(ignore_permissions=True)

	def test_a_better_score_updates_the_draft_and_keeps_its_id(self):
		student = self.students[0]
		attempt = self.finish(student, correct=12)
		before = self.certificate(student)
		self.assertEqual(before.band, "Pass")
		answers = frappe.get_all("Lab Test Answer", filters={"parent": attempt}, fields=["name", "item"])
		answer = next(a for a in answers if frappe.db.get_value("Lab Test Answer", a.name, "final_score") == 0)
		with as_user(self.t1):
			api.override_score(answer.name, 1, "Marked wrongly")
		after = self.certificate(student)
		self.assertEqual((after.name, after.certificate_id, after.marks_obtained), (before.name, before.certificate_id, 13))
		self.assertEqual(frappe.db.count("Lab Certificate", {"student": student}), 1)

	def test_ids_are_unique_and_follow_the_pattern(self):
		for student in self.students[:3]:
			self.finish(student)
		found = frappe.get_all("Lab Certificate", filters={"course": COURSE}, pluck="certificate_id")
		self.assertEqual(len(found), 3)
		self.assertEqual(len(set(found)), 3)
		for cid in found:
			self.assertRegex(cid, r"^CL-\d{4}-\d{6}-[A-Z2-9]{4}$")

	def test_an_organisation_can_have_its_own_prefix(self):
		frappe.db.set_value("Lab Organisation", self.org, "id_prefix", "TE")
		self.finish(self.students[0])
		self.assertTrue(self.certificate(self.students[0]).certificate_id.startswith("TE-"))
		frappe.db.set_value("Lab Organisation", self.org, "id_prefix", None)

	def test_the_name_and_grade_are_copied_at_issue_time(self):
		student = self.students[0]
		self.finish(student)
		frappe.db.set_value("User", student, "first_name", "Renamed")
		frappe.db.set_value("Lab Class", self.class1, "grade", 9)
		cert = self.certificate(student)
		self.assertEqual((cert.full_name, cert.grade_label), ("ce.s1", "Grade 6"))

	def test_a_student_in_two_classes_gets_the_class_that_has_the_final_test(self):
		other = make_class("Ce class other", self.t2, [self.students[0]])
		frappe.db.set_value("Lab Class", other, "issuing_organisation", self.other_org)
		self.finish(self.students[0])
		self.assertEqual(self.certificate(self.students[0]).lab_class, self.class1)


class TestImmutability(CertificateCase):
	def approved(self):
		self.finish(self.students[0])
		doc = frappe.get_doc("Lab Certificate", self.certificate(self.students[0]).name)
		doc.status = "Approved"
		doc.save(ignore_permissions=True)
		return doc

	def test_marks_cannot_change_once_approved(self):
		doc = self.approved()
		for field, value in (("marks_obtained", 1), ("percentage", 5), ("band", "Pass"), ("full_name", "Someone Else"), ("certificate_id", "CL-2026-000001-AAAA"), ("course", "x"), ("completion_date", "2020-01-01")):
			fresh = frappe.get_doc("Lab Certificate", doc.name)
			fresh.set(field, value)
			with self.assertRaises(frappe.ValidationError, msg=field):
				fresh.save(ignore_permissions=True)

	def test_an_approved_certificate_cannot_go_back_to_draft_and_a_revoked_one_cannot_be_approved(self):
		doc = self.approved()
		doc.status = "Draft"
		with self.assertRaises(frappe.ValidationError):
			doc.save(ignore_permissions=True)
		doc = frappe.get_doc("Lab Certificate", doc.name)
		doc.status = "Revoked"
		doc.save(ignore_permissions=True)
		doc.status = "Approved"
		with self.assertRaises(frappe.ValidationError):
			doc.save(ignore_permissions=True)

	def test_a_new_score_never_changes_an_approved_certificate(self):
		doc = self.approved()
		before = frappe.db.get_value("Lab Certificate", doc.name, ["marks_obtained", "band"], as_dict=True)
		self.assertIsNone(service.sync_student_course(self.students[0], COURSE))
		self.assertEqual(frappe.db.get_value("Lab Certificate", doc.name, ["marks_obtained", "band"], as_dict=True), before)

	def test_only_a_draft_can_be_deleted(self):
		doc = self.approved()
		frappe.flags.in_test = False
		try:
			with self.assertRaises(frappe.ValidationError):
				frappe.delete_doc("Lab Certificate", doc.name, ignore_permissions=True)
		finally:
			frappe.flags.in_test = True

	def test_changes_are_tracked_in_the_version_history(self):
		self.assertTrue(frappe.get_meta("Lab Certificate").track_changes)
		doc = self.approved()
		doc = frappe.get_doc("Lab Certificate", doc.name)
		doc.status = "Revoked"
		doc.revoked_reason = "Issued in error"
		doc.save(ignore_permissions=True, ignore_version=False)  # Frappe's test runner switches version history off by default
		data = frappe.db.get_value("Version", {"ref_doctype": "Lab Certificate", "docname": doc.name}, "data")
		self.assertIn("Revoked", data)


class TestPermissionsOnTheDocType(CertificateCase):
	def setUp(self):
		super().setUp()
		self.finish(self.students[0])
		self.name = self.certificate(self.students[0]).name
		frappe.get_doc({"doctype": "Has Role", "parent": self.manager, "parenttype": "User", "parentfield": "roles", "role": "Code Lab Certificate Manager"}).insert(ignore_permissions=True)
		frappe.clear_cache(user=self.manager)

	def test_a_teacher_reads_certificates_of_their_own_classes_including_drafts(self):
		with as_user(self.t1):
			names = frappe.get_list("Lab Certificate", pluck="name")
			self.assertIn(self.name, names)
			self.assertTrue(frappe.has_permission("Lab Certificate", "read", self.name))

	def test_a_teacher_cannot_write_and_another_teacher_sees_nothing(self):
		with as_user(self.t1):
			self.assertFalse(frappe.has_permission("Lab Certificate", "write", self.name))
			self.assertFalse(frappe.has_permission("Lab Certificate", "delete", self.name))
			self.assertFalse(frappe.has_permission("Lab Certificate", "create"))
		with as_user(self.t2):
			self.assertEqual(frappe.get_list("Lab Certificate", pluck="name"), [])
			self.assertFalse(frappe.has_permission("Lab Certificate", "read", self.name))

	def test_a_student_has_no_doctype_access(self):
		with as_user(self.students[0]):
			with self.assertRaises(frappe.PermissionError):
				frappe.get_list("Lab Certificate", pluck="name")
			self.assertFalse(frappe.has_permission("Lab Certificate", "read", self.name))

	def test_a_certificate_manager_reads_everything_and_may_write(self):
		with as_user(self.manager):
			self.assertIn(self.name, frappe.get_list("Lab Certificate", pluck="name"))
			self.assertTrue(frappe.has_permission("Lab Certificate", "write", self.name))
			self.assertFalse(frappe.has_permission("Lab Certificate", "delete", self.name))

	def test_the_manager_role_exists_with_no_desk_access(self):
		role = frappe.get_doc("Role", "Code Lab Certificate Manager")
		self.assertEqual((role.desk_access, role.home_page), (0, "codelab"))


class TestSettingsAndOrganisations(CertificateCase):
	def test_the_settings_have_their_defaults(self):
		cfg = service.settings()
		self.assertEqual((cfg.distinction, cfg.merit, cfg.id_prefix), (85, 70, "CL"))
		self.assertTrue(cfg.email_subject)

	def test_settings_are_validated(self):
		settings = frappe.get_doc("Lab Certificate Settings")
		for distinction, merit in ((70, 70), (60, 70), (101, 70), (85, 0)):
			settings.distinction_percentage, settings.merit_percentage = distinction, merit
			with self.assertRaises(frappe.ValidationError, msg=(distinction, merit)):
				settings.validate()
		settings.distinction_percentage, settings.merit_percentage = 85, 70
		settings.id_prefix = "x"
		with self.assertRaises(frappe.ValidationError):
			settings.validate()
		settings.id_prefix = "cl"
		settings.verify_base_url = "javascript:alert(1)"
		with self.assertRaises(frappe.ValidationError):
			settings.validate()
		settings.verify_base_url = "https://codelab.school.org/"
		settings.validate()
		self.assertEqual((settings.id_prefix, settings.verify_base_url), ("CL", "https://codelab.school.org"))

	def test_an_organisation_needs_hex_colours_and_a_sane_prefix(self):
		doc = frappe.get_doc({"doctype": "Lab Organisation", "title": "Bad Colours", "accent_primary": "purple", "accent_secondary": "#20293A", "signatory_name": "X"})
		with self.assertRaises(frappe.ValidationError):
			doc.insert(ignore_permissions=True)
		doc = frappe.get_doc({"doctype": "Lab Organisation", "title": "Bad Prefix", "accent_primary": "#7b27c4", "accent_secondary": "#20293A", "signatory_name": "X", "id_prefix": "toolong"})
		with self.assertRaises(frappe.ValidationError):
			doc.insert(ignore_permissions=True)

	def test_the_two_organisations_are_seeded_once_with_their_files(self):
		ensure_organisations()
		self.assertEqual(ensure_organisations(), [])
		tech = frappe.get_doc("Lab Organisation", {"title": "TechEthica Islamic Tech Academy"})
		afwan = frappe.get_doc("Lab Organisation", {"title": "Afwan English Medium School"})
		self.assertEqual((tech.accent_primary, tech.accent_secondary), ("#7B27C4", "#20293A"))
		self.assertEqual((afwan.accent_primary, afwan.accent_secondary), ("#5A4E93", "#EAB12B"))
		self.assertEqual((tech.tagline_line_1, tech.tagline_line_2), ("TECHETHICA ISLAMIC TECH ACADEMY", "A unit of Mahad Al-Ithqaan Educational Trust"))
		self.assertFalse(afwan.tagline_line_1)
		self.assertEqual(afwan.tagline_line_2, "A unit of Mahad Al-Ithqaan Educational Trust")
		for org in (tech, afwan):
			self.assertEqual((org.signatory_name, org.signatory_title), ("Khalandar Sihan", "Lead Instructor & Program Coordinator"))
			self.assertEqual(org.footer_text, "Learning platform by Hira Computing Systems")
			self.assertTrue(frappe.db.exists("File", {"file_url": org.logo, "attached_to_name": org.name}))
			self.assertTrue(frappe.db.exists("File", {"file_url": org.signature_image, "attached_to_name": org.name}))
		self.assertTrue(tech.logo.endswith("techethica-logo.png"))
		self.assertTrue(afwan.logo.endswith("afwan-logo.png"))

	def test_an_edited_organisation_is_never_overwritten_by_the_seed(self):
		ensure_organisations()
		frappe.db.set_value("Lab Organisation", {"title": "Afwan English Medium School"}, "signatory_name", "Someone Else")
		ensure_organisations()
		self.assertEqual(frappe.db.get_value("Lab Organisation", {"title": "Afwan English Medium School"}, "signatory_name"), "Someone Else")

	def test_new_fields_on_class_and_course_have_the_documented_defaults(self):
		course = frappe.get_doc("Lab Course", make_course("cert-defaults"))
		self.assertEqual((course.certificate_enabled, course.final_test, course.certificate_pass_percentage), (0, None, 50))
