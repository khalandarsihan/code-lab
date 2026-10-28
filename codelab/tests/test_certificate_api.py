"""The certificate API: who may see, download, approve, revoke, reissue and email what; ZIP; reports; the public verification endpoint."""

import io
import zipfile
from unittest import mock

import frappe

from codelab import api
from codelab.certificates import api as certificate_api
from codelab.certificates import ids, service
from codelab.exceptions import InvalidAttempt
from codelab.institutes import default_institute
from codelab.tests.test_certificate_service import ServiceCase
from codelab.tests.utils import (
	TEST_SIGNING_KEY,
	as_user,
	complete_course,
	make_class,
	make_member,
	make_student,
)

NOT_FOUND = "We could not find a certificate with that ID."


class ApiCase(ServiceCase):
	def setUp(self):
		super().setUp()
		self.renderer()  # one browser for the whole test; approve() below reuses it
		frappe.cache().delete_keys("codelab:verify")
		self.manager_user = "Administrator"
		self.cm = make_student("ce.cm@codelab.test")  # becomes a Certificate Manager below
		make_member(self.cm, default_institute(), "Certificate Manager")  # the role follows from the membership
		frappe.clear_cache(user=self.cm)
		self.addCleanup(frappe.set_user, "Administrator")

	def approved(self, student, correct=18):
		name = self.draft(student, correct)
		self.approve(name)
		return name

	def sent(self):
		return {k: frappe.local.response.get(k) for k in ("filename", "type", "content_type", "display_content_as")}, frappe.local.response.get("filecontent")


class TestStudentView(ApiCase):
	def test_a_student_sees_only_their_own_approved_certificates(self):
		mine = self.approved(self.students[0])
		draft = self.draft(self.students[1])
		revoked = self.approved(self.students[2])
		service.revoke(revoked, "Issued in error", "Administrator")
		with as_user(self.students[0]):
			names = [c["name"] for c in api.get_my_certificates()]
		self.assertEqual(names, [mine])
		for student in (self.students[1], self.students[2], self.students[3]):
			with as_user(student):
				self.assertEqual(api.get_my_certificates(), [])
		self.assertNotIn(draft, names)

	def test_the_student_view_has_what_the_page_needs_and_no_one_elses_data(self):
		self.approved(self.students[0])
		with as_user(self.students[0]):
			(cert,) = api.get_my_certificates()
		self.assertEqual(cert["course_title"], "Cert Course")
		self.assertEqual((cert["grade_label"], cert["band"], cert["marks_obtained"], cert["marks_total"], cert["status"]), ("Grade 6", "Distinction", 18, 20, "Approved"))
		self.assertTrue(cert["verify_url"].endswith(f"/verify/{cert['certificate_id']}"))
		self.assertTrue(cert["has_files"])
		self.assertNotIn("revoked_reason", {k for k, v in cert.items() if v})

	def test_a_guest_is_refused(self):
		with as_user("Guest"):
			with self.assertRaises(frappe.AuthenticationError):
				api.get_my_certificates()
			with self.assertRaises(frappe.AuthenticationError):
				api.download_certificate("x", "pdf")
			with self.assertRaises(frappe.AuthenticationError):
				api.list_certificates()


class TestDownloads(ApiCase):
	def test_a_student_downloads_their_own_pdf_and_png(self):
		name = self.approved(self.students[0])
		with as_user(self.students[0]):
			api.download_certificate(name, "pdf")
			meta, content = self.sent()
			self.assertEqual((meta["type"], meta["content_type"], meta["display_content_as"]), ("download", "application/pdf", "attachment"))
			self.assertEqual(meta["filename"], "ce.s1 - Cert Course.pdf")
			self.assertTrue(content.startswith(b"%PDF"))
			api.download_certificate(name, "png", 1)
			meta, content = self.sent()
			self.assertEqual((meta["content_type"], meta["display_content_as"]), ("image/png", "inline"))
			self.assertTrue(content.startswith(b"\x89PNG"))

	def test_nobody_else_can_reach_it_and_the_answer_is_the_same_as_for_a_name_that_does_not_exist(self):
		name = self.approved(self.students[0])
		errors = []
		for user in (self.students[1], self.t2):
			with as_user(user):
				with self.assertRaises(frappe.DoesNotExistError) as raised:
					api.download_certificate(name, "pdf")
				errors.append(str(raised.exception))
		with as_user(self.students[1]):
			with self.assertRaises(frappe.DoesNotExistError) as raised:
				api.download_certificate("does-not-exist", "pdf")
			errors.append(str(raised.exception))
		self.assertEqual(len(set(errors)), 1, errors)

	def test_a_draft_has_no_files_for_anyone_not_even_its_student(self):
		name = self.draft(self.students[0])
		for user in (self.students[0], self.t1):
			with as_user(user), self.assertRaises(frappe.DoesNotExistError):
				api.download_certificate(name, "pdf")

	def test_a_revoked_certificate_is_gone_for_its_student(self):
		name = self.approved(self.students[0])
		service.revoke(name, "Issued in error", "Administrator")
		with as_user(self.students[0]), self.assertRaises(frappe.DoesNotExistError):
			api.download_certificate(name, "pdf")

	def test_a_teacher_downloads_approved_certificates_of_their_own_class_only(self):
		name = self.approved(self.students[0])
		with as_user(self.t1):
			api.download_certificate(name, "pdf")
			self.assertTrue(self.sent()[1].startswith(b"%PDF"))
		with as_user(self.t2), self.assertRaises(frappe.DoesNotExistError):
			api.download_certificate(name, "pdf")

	def test_a_manager_downloads_a_revoked_certificate_for_the_record(self):
		name = self.approved(self.students[0])
		service.revoke(name, "Issued in error", "Administrator")
		with as_user(self.cm):
			api.download_certificate(name, "pdf")
			self.assertTrue(self.sent()[1].startswith(b"%PDF"))

	def test_bad_formats_are_refused(self):
		name = self.approved(self.students[0])
		with as_user(self.students[0]):
			for bad in ("exe", "", None, "pdf; rm", "PDF"):
				with self.assertRaises(InvalidAttempt, msg=bad):
					api.download_certificate(name, bad)

	def test_an_arabic_name_gives_a_safe_file_name(self):
		name = self.approved(self.students[0])
		frappe.db.set_value("Lab Certificate", name, "full_name", "عائشة")
		with as_user(self.students[0]):
			api.download_certificate(name, "pdf")
		self.assertEqual(self.sent()[0]["filename"], "Cert Course.pdf")
		self.assertEqual(certificate_api._ascii_name('a/b\\c:d"e.pdf'), "a b c d e.pdf")

	def test_a_manager_previews_a_draft_marked_as_a_draft(self):
		name = self.draft(self.students[0])
		with as_user(self.cm):
			api.preview_certificate(name)
		meta, content = self.sent()
		self.assertEqual((meta["display_content_as"], meta["content_type"]), ("inline", "application/pdf"))
		from pypdf import PdfReader

		text = PdfReader(io.BytesIO(content)).pages[0].extract_text()
		self.assertIn("Draft preview", text)
		self.assertIn("ce.s1", text)
		self.assertIsNone(frappe.db.get_value("Lab Certificate", name, "pdf_file"))  # never stored
		for user in (self.students[0], self.t1):
			with as_user(user), self.assertRaises(frappe.PermissionError):
				api.preview_certificate(name)


class TestListing(ApiCase):
	def setUp(self):
		super().setUp()
		self.a = self.approved(self.students[0])
		self.b = self.draft(self.students[1], correct=14)
		self.c = self.approved(self.students[2], correct=12)
		service.revoke(self.c, "Issued in error", "Administrator")

	def names(self, user, **filters):
		with as_user(user):
			return {r["name"] for r in api.list_certificates(filters)["rows"]}

	def test_a_manager_lists_everything_and_filters(self):
		self.assertEqual(self.names(self.cm), {self.a, self.b, self.c})
		self.assertEqual(self.names(self.cm, status="Draft"), {self.b})
		self.assertEqual(self.names(self.cm, status="Revoked"), {self.c})
		self.assertEqual(self.names(self.cm, course=COURSE_NAME), {self.a, self.b, self.c})
		self.assertEqual(self.names(self.cm, course="nothing"), set())
		self.assertEqual(self.names(self.cm, class_name=self.class1), {self.a, self.b, self.c})
		self.assertEqual(self.names(self.cm, organisation=self.org), {self.a, self.b, self.c})
		self.assertEqual(self.names(self.cm, organisation=self.other_org), set())

	def test_search_by_name_or_id(self):
		cid = frappe.db.get_value("Lab Certificate", self.b, "certificate_id")
		self.assertEqual(self.names(self.cm, search="ce.s2"), {self.b})
		self.assertEqual(self.names(self.cm, search=cid), {self.b})
		self.assertEqual(self.names(self.cm, search=cid[-9:]), {self.b})
		self.assertEqual(self.names(self.cm, search="zzzz"), set())

	def test_counts_ignore_the_status_filter_and_totals_do_not(self):
		with as_user(self.cm):
			result = api.list_certificates({"status": "Draft"})
		self.assertEqual((result["total"], result["counts"]), (1, {"Draft": 1, "Approved": 1, "Revoked": 1}))

	def test_paging(self):
		with as_user(self.cm):
			first = api.list_certificates({}, limit=2, offset=0)
			second = api.list_certificates({}, limit=2, offset=2)
		self.assertEqual((len(first["rows"]), len(second["rows"]), first["total"]), (2, 1, 3))
		self.assertFalse({r["name"] for r in first["rows"]} & {r["name"] for r in second["rows"]})

	def test_a_teacher_sees_their_own_classes_including_drafts_and_nobody_elses(self):
		self.assertEqual(self.names(self.t1), {self.a, self.b, self.c})
		self.assertEqual(self.names(self.t2), set())
		self.assertEqual(self.names(self.t2, class_name=self.class1), set())  # asking for another teacher's class gives nothing
		with as_user(self.t1):
			rows = api.list_certificates({})["rows"]
		self.assertTrue(all("email" not in r for r in rows))

	def test_a_student_cannot_list(self):
		with as_user(self.students[0]), self.assertRaises(frappe.PermissionError):
			api.list_certificates({})

	def test_bad_filters_are_refused(self):
		with as_user(self.cm):
			for bad in ("not json", [1], {"status": "Hacked"}, {"course": 5}, {"search": "x" * 500}):
				with self.assertRaises(InvalidAttempt, msg=str(bad)):
					api.list_certificates(bad)
			self.assertEqual(api.list_certificates('{"status": "Draft"}')["total"], 1)  # a JSON string is fine (a GET request)


COURSE_NAME = "cert-course"


class TestActionsNeedAManager(ApiCase):
	def test_students_and_teachers_cannot_approve_revoke_reissue_email_or_zip(self):
		draft = self.draft(self.students[0])
		approved = self.approved(self.students[1])
		calls = [
			lambda: api.approve_certificates([draft]),
			lambda: api.revoke_certificate(approved, "reason"),
			lambda: api.reissue_certificate(approved),
			lambda: api.send_certificate_email(approved),
			lambda: api.download_class_zip(self.class1),
			lambda: api.get_eligibility_report(),
		]
		for user in (self.students[0], self.students[1], self.t1, self.t2):
			for call in calls:
				with as_user(user), self.assertRaises(frappe.PermissionError):
					call()
		self.assertEqual(frappe.db.get_value("Lab Certificate", draft, "status"), "Draft")
		self.assertEqual(frappe.db.get_value("Lab Certificate", approved, "status"), "Approved")

	def test_a_certificate_manager_can(self):
		draft = self.draft(self.students[0])
		with as_user(self.cm):
			result = api.approve_certificates([draft])
			self.assertEqual(result["approved"], [draft])
			self.assertEqual(api.revoke_certificate(draft, "Issued in error"), {"name": draft, "status": "Revoked"})

	def test_the_system_manager_can_too(self):
		draft = self.draft(self.students[0])
		with as_user("Administrator"):
			self.assertEqual(api.approve_certificates(f'["{draft}"]')["approved"], [draft])

	def test_the_names_must_be_a_sensible_list(self):
		with as_user(self.cm):
			for bad in ([], "", None, [""], [1], ["a"] * 101, {"a": 1}):
				with self.assertRaises(InvalidAttempt, msg=str(bad)):
					api.approve_certificates(bad)

	def test_reissue_through_the_api_keeps_the_id(self):
		name = self.approved(self.students[0])
		cid = frappe.db.get_value("Lab Certificate", name, "certificate_id")
		with as_user(self.cm):
			result = api.reissue_certificate(name)
		self.assertEqual((result["certificate_id"], result["revision"]), (cid, 2))

	def test_revoking_needs_a_reason(self):
		name = self.approved(self.students[0])
		with as_user(self.cm), self.assertRaises(service.CertificateError):
			api.revoke_certificate(name, "  ")

	def test_emailing_through_the_api_never_sends_a_draft(self):
		draft = self.draft(self.students[0])
		with mock.patch("frappe.sendmail") as sendmail, as_user(self.cm):
			with self.assertRaises(service.CertificateError):
				api.send_certificate_email(draft)
		sendmail.assert_not_called()

	def test_approving_with_the_email_flag_emails_the_approved_ones_only(self):
		a, b = self.draft(self.students[0]), self.draft(self.students[1], correct=12)
		self.approve(b)
		with mock.patch("frappe.sendmail") as sendmail, as_user(self.cm):
			result = api.approve_certificates([a, b], email=1)
		self.assertEqual((result["approved"], result["emailed"]), ([a], [a]))
		self.assertEqual(sendmail.call_count, 1)


class TestZip(ApiCase):
	def zip_of(self, user, *args, **kwargs):
		with as_user(user):
			api.download_class_zip(*args, **kwargs)
		meta, content = self.sent()
		return meta, zipfile.ZipFile(io.BytesIO(content))

	def test_the_zip_holds_one_pdf_per_approved_certificate_named_student_dash_course(self):
		self.approved(self.students[0])
		self.approved(self.students[1])
		self.draft(self.students[2])
		revoked = self.approved(self.students[3])
		service.revoke(revoked, "Issued in error", "Administrator")
		meta, archive = self.zip_of(self.cm, self.class1)
		self.assertEqual(meta["content_type"], "application/zip")
		self.assertEqual(sorted(archive.namelist()), ["ce.s1 - Cert Course.pdf", "ce.s2 - Cert Course.pdf"])
		for info in archive.infolist():
			self.assertTrue(archive.read(info).startswith(b"%PDF"))

	def test_two_students_with_the_same_name_do_not_overwrite_each_other(self):
		a = self.approved(self.students[0])
		b = self.approved(self.students[1])
		frappe.db.set_value("Lab Certificate", b, "full_name", "ce.s1")
		_meta, archive = self.zip_of(self.cm, self.class1, COURSE_NAME)
		self.assertEqual(sorted(archive.namelist()), ["ce.s1 - Cert Course (2).pdf", "ce.s1 - Cert Course.pdf"])
		self.assertNotEqual(a, b)

	def test_path_characters_in_a_name_cannot_escape_the_zip(self):
		name = self.approved(self.students[0])
		frappe.db.set_value("Lab Certificate", name, "full_name", "../../etc/passwd")
		_meta, archive = self.zip_of(self.cm, self.class1)
		self.assertEqual(archive.namelist(), ["etc passwd - Cert Course.pdf"])

	def test_nothing_to_download_is_an_error_and_drafts_cannot_be_asked_for(self):
		self.draft(self.students[0])
		with as_user(self.cm):
			with self.assertRaises(frappe.DoesNotExistError):
				api.download_class_zip(self.class1)
			for bad in ("Draft", "Revoked", "anything"):
				with self.assertRaises(InvalidAttempt):
					api.download_class_zip(self.class1, None, bad)
			with self.assertRaises(frappe.DoesNotExistError):
				api.download_class_zip("no-such-class")

	def test_the_course_filter(self):
		self.approved(self.students[0])
		with as_user(self.cm), self.assertRaises(frappe.DoesNotExistError):
			api.download_class_zip(self.class1, "another-course")


class TestReports(ApiCase):
	def test_the_eligibility_report_says_who_is_missing_what(self):
		done = self.draft(self.students[0])
		self.finish(self.students[1], tasks=False)  # test taken, tasks not done
		complete_course(self.students[2], [self.lesson])  # tasks done, no test
		with as_user(self.cm):
			report = api.get_eligibility_report(COURSE_NAME, self.class1)
		rows = {r["student"]: r for r in report["rows"]}
		self.assertEqual(rows[self.students[0]]["status"], "waiting")
		self.assertEqual(rows[self.students[0]]["certificate"], done)
		self.assertEqual((rows[self.students[1]]["status"], rows[self.students[1]]["missing"]), ("not_eligible", ["tasks_incomplete"]))
		self.assertEqual((rows[self.students[2]]["status"], rows[self.students[2]]["missing"]), ("not_eligible", ["no_attempt"]))
		self.assertEqual(rows[self.students[3]]["missing"], ["tasks_incomplete", "no_attempt"])
		self.assertEqual((rows[self.students[1]]["tasks_passed"], rows[self.students[1]]["tasks_total"]), (0, 2))
		self.assertTrue(report["signing_key_configured"])
		self.assertEqual(report["counts"], {"waiting": 1, "not_eligible": 3})

	def test_courses_that_will_never_issue_and_classes_without_an_organisation_are_listed(self):
		other = make_class("Ce no org", self.t2, [self.students[4]])
		frappe.db.set_value("Lab Course", COURSE_NAME, "final_test", None)
		with as_user(self.cm):
			report = api.get_eligibility_report()
		self.assertIn({"course": COURSE_NAME, "title": "Cert Course", "reason": "no_final_test"}, report["courses_not_issuing"])
		self.assertIn(other, [c["name"] for c in report["classes_without_organisation"]])
		self.enable(certificate_enabled=0)
		with as_user(self.cm):
			report = api.get_eligibility_report()
		self.assertIn({"course": COURSE_NAME, "title": "Cert Course", "reason": "off"}, report["courses_not_issuing"])
		frappe.conf.codelab_certificate_key = None
		with as_user(self.cm):
			self.assertFalse(api.get_eligibility_report()["signing_key_configured"])

	def test_the_overview_is_light_and_for_managers_only(self):
		other = make_class("Ce no org 2", self.t2, [self.students[4]])
		frappe.db.set_value("Lab Course", COURSE_NAME, "final_test", None)
		with as_user(self.cm):
			overview = api.get_certificate_overview()
		self.assertNotIn("rows", overview)
		self.assertTrue(overview["signing_key_configured"])
		# a manager is offered the organisations of their own institute (its classes' and its own); the platform admin is offered all
		self.assertEqual([o["title"] for o in overview["organisations"] if o["title"] in ("Test Academy", "Other Academy")], ["Test Academy"])
		with as_user("Administrator"):
			everything = api.get_certificate_overview()
		self.assertEqual([o["title"] for o in everything["organisations"] if o["title"] in ("Test Academy", "Other Academy")], ["Other Academy", "Test Academy"])
		self.assertIn(other, [c["name"] for c in overview["classes"]])
		self.assertIn(COURSE_NAME, [c["name"] for c in overview["courses"]])
		self.assertIn({"course": COURSE_NAME, "title": "Cert Course", "reason": "no_final_test"}, overview["courses_not_issuing"])
		for user in (self.students[0], self.t1):
			with as_user(user), self.assertRaises(frappe.PermissionError):
				api.get_certificate_overview()
		with as_user("Guest"), self.assertRaises(frappe.AuthenticationError):
			api.get_certificate_overview()

	def test_a_teacher_gets_the_statuses_of_their_own_class_only(self):
		self.draft(self.students[0])
		approved = self.approved(self.students[1])
		service.revoke(approved, "Issued in error", "Administrator")
		self.approved(self.students[2], correct=12)
		with as_user(self.t1):
			report = api.get_class_certificates(self.class1)
		by_student = {r["student"]: r["status"] for r in report["rows"]}
		from codelab.institutes import handle_for

		# a teacher sees usernames, not emails
		self.assertEqual(by_student, {handle_for(self.students[0]): "waiting", handle_for(self.students[1]): "revoked", handle_for(self.students[2]): "approved", handle_for(self.students[3]): "not_eligible"})
		self.assertFalse(report["is_manager"])
		with as_user(self.t2), self.assertRaises(frappe.DoesNotExistError):
			api.get_class_certificates(self.class1)
		with as_user(self.students[0]), self.assertRaises(frappe.PermissionError):
			api.get_class_certificates(self.class1)
		with as_user(self.cm):
			self.assertTrue(api.get_class_certificates(self.class1)["is_manager"])
		with as_user(self.t1), self.assertRaises(frappe.DoesNotExistError):
			api.get_class_certificates("no-such-class")


class TestVerification(ApiCase):
	def verify(self, value, user="Guest"):
		with as_user(user):
			return api.verify_certificate(value)

	def not_found(self, value):
		with self.assertRaises(frappe.DoesNotExistError) as raised:
			self.verify(value)
		return str(raised.exception)

	def test_a_valid_certificate_shows_the_printed_facts_and_nothing_else(self):
		name = self.approved(self.students[0])
		cid = frappe.db.get_value("Lab Certificate", name, "certificate_id")
		result = self.verify(cid)
		self.assertEqual(
			result,
			{"status": "valid", "certificate_id": cid, "full_name": "ce.s1", "course": "Cert Course", "organisation": "Test Academy", "completion_date": str(frappe.db.get_value("Lab Certificate", name, "completion_date")), "band": "Distinction"},
		)
		blob = str(result)
		for secret in (self.students[0], "18", "Ce class 1", "Grade 6", "marks", "percentage", self.class1):
			self.assertNotIn(secret, blob.replace(cid, ""))

	def test_it_works_for_a_logged_in_user_and_for_a_lower_case_copy_of_the_id(self):
		cid = frappe.db.get_value("Lab Certificate", self.approved(self.students[0]), "certificate_id")
		self.assertEqual(self.verify(cid.lower(), self.students[1])["status"], "valid")

	def test_a_revoked_certificate_shows_only_that_it_is_revoked(self):
		name = self.approved(self.students[0])
		cid = frappe.db.get_value("Lab Certificate", name, "certificate_id")
		service.revoke(name, "Issued to the wrong student", "Administrator")
		self.assertEqual(self.verify(cid), {"status": "revoked", "certificate_id": cid})

	def test_every_kind_of_not_found_gives_the_same_answer(self):
		name = self.approved(self.students[0])
		cid = frappe.db.get_value("Lab Certificate", name, "certificate_id")
		draft = frappe.db.get_value("Lab Certificate", self.draft(self.students[1]), "certificate_id")
		forged_check = cid[:-1] + ("A" if cid[-1] != "A" else "B")
		unknown = ids.make_id("CL", 2026, 999999, TEST_SIGNING_KEY)  # well formed, correctly signed, but never issued
		other_key = ids.make_id("CL", 2026, 1, "a-completely-different-key")
		messages = {
			self.not_found(v)
			for v in (None, "", " ", "garbage", "CL-2026-000001", forged_check, unknown, other_key, draft, "A" * 300, "'; drop table x;--", "../../etc/passwd", 5, ["x"], {"a": 1}, cid + "x", "CL-2026-000001-ABC0")
		}
		self.assertEqual(messages, {NOT_FOUND})

	def test_a_draft_is_never_confirmed(self):
		draft = frappe.db.get_value("Lab Certificate", self.draft(self.students[0]), "certificate_id")
		self.assertEqual(self.not_found(draft), NOT_FOUND)

	def test_the_database_is_not_asked_about_a_malformed_or_forged_id(self):
		cid = frappe.db.get_value("Lab Certificate", self.approved(self.students[0]), "certificate_id")
		forged = cid[:-1] + ("A" if cid[-1] != "A" else "B")
		for value in ("garbage", forged, "x" * 100):
			with mock.patch.object(frappe.db, "get_value") as get_value:
				with self.assertRaises(frappe.DoesNotExistError):
					self.verify(value)
			get_value.assert_not_called()

	def test_without_a_signing_key_nothing_verifies(self):
		cid = frappe.db.get_value("Lab Certificate", self.approved(self.students[0]), "certificate_id")
		frappe.conf.codelab_certificate_key = None
		self.assertEqual(self.not_found(cid), NOT_FOUND)

	def test_it_is_rate_limited_per_address_and_the_limit_is_not_an_enumeration_signal(self):
		frappe.conf.codelab_verify_rate_limit = 3
		self.addCleanup(lambda: setattr(frappe.conf, "codelab_verify_rate_limit", None))
		for _i in range(3):
			self.not_found("CL-2026-000001-ABCD")
		with self.assertRaises(frappe.TooManyRequestsError):
			self.verify("CL-2026-000001-ABCD")
		cid = frappe.db.get_value("Lab Certificate", self.approved(self.students[0]), "certificate_id")
		with self.assertRaises(frappe.TooManyRequestsError):  # a real ID is refused the same way once over the limit
			self.verify(cid)

	def test_there_is_no_way_to_list_or_search(self):
		self.approved(self.students[0])
		for call in (lambda: api.verify_certificate(), lambda: api.verify_certificate("CL"), lambda: api.verify_certificate("%")):
			with as_user("Guest"), self.assertRaises(frappe.DoesNotExistError):
				call()
		self.assertNotIn("search", certificate_api.verify_certificate.__code__.co_varnames[: certificate_api.verify_certificate.__code__.co_argcount])

	def test_only_verification_works_without_a_login(self):
		calls = {
			"get_my_certificates": (),
			"download_certificate": ("x", "pdf"),
			"preview_certificate": ("x",),
			"list_certificates": ({},),
			"approve_certificates": (["x"],),
			"revoke_certificate": ("x", "why"),
			"reissue_certificate": ("x",),
			"send_certificate_email": ("x",),
			"download_class_zip": ("x",),
			"get_eligibility_report": (),
			"get_certificate_overview": (),
			"get_class_certificates": ("x",),
		}
		for name, args in calls.items():
			with as_user("Guest"), self.assertRaises(frappe.AuthenticationError, msg=name):
				getattr(api, name)(*args)
		self.assertTrue(certificate_api.verify_certificate in frappe.guest_methods)
		with as_user("Guest"), self.assertRaises(frappe.DoesNotExistError):
			api.verify_certificate("CL-2026-000001-ABCD")  # an answer (not found), not a login wall


class TestSessionAndRoute(ApiCase):
	def test_the_session_lists_the_manager_role_only_for_people_who_have_it(self):
		with as_user(self.cm):
			info = api.get_session()
		self.assertEqual((info["role"], info["roles"]), ("student", ["Code Lab Certificate Manager", "Code Lab Student"]))
		for user, role, roles in ((self.t1, "teacher", ["Code Lab Teacher"]), (self.students[0], "student", ["Code Lab Student"])):
			with as_user(user):
				info = api.get_session()
			self.assertEqual((info["role"], info["roles"]), (role, roles))
			self.assertEqual(set(info), {"user", "full_name", "roles", "role", "image", "language", "platform_admin", "institute", "institutes", "must_change_password"})  # the institute keys of Job 10 and nothing else

	def test_a_user_who_only_manages_certificates_is_a_manager_and_may_use_code_lab(self):
		only = frappe.get_doc({"doctype": "User", "email": "ce.only@codelab.test", "first_name": "Only", "send_welcome_email": 0, "roles": [{"role": "Code Lab Certificate Manager"}]}).insert(ignore_permissions=True).name
		with as_user(only):
			info = api.get_session()
			self.assertEqual((info["role"], info["roles"]), ("manager", ["Code Lab Certificate Manager"]))
			self.assertEqual(api.get_my_certificates(), [])
			self.assertEqual(api.list_certificates({})["rows"], [])

	def test_the_verify_route_serves_the_app_shell_and_never_puts_the_id_in_the_page(self):
		from codelab.www import verify

		routes = [r for r in frappe.get_hooks("website_route_rules") if r.get("to_route") == "verify"]
		self.assertEqual(routes, [{"from_route": "/verify/<certificate_id>", "to_route": "verify"}])
		with mock.patch.object(verify, "_head_tags", return_value="<script src='/x.js'></script>"):
			context = frappe._dict()
			with as_user("Guest"):
				frappe.form_dict.certificate_id = "CL-2026-000123-K7QM"
				verify.get_context(context)
		self.assertNotIn("CL-2026", str(context))
		self.assertEqual(context.no_cache, 1)
		html = open(frappe.get_app_path("codelab", "www", "verify.html")).read()
		self.assertIn('name="robots" content="noindex', html)
		self.assertNotIn("certificate_id", html)
