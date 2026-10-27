"""Approving, revoking, reissuing and emailing certificates, and where the files go. Needs Chromium for the drawing (see test_certificate_render)."""

import io
from unittest import mock

import frappe
from pypdf import PdfReader

from codelab import api
from codelab.certificates import service
from codelab.tests.test_certificates import CertificateCase
from codelab.tests.utils import as_user, renderer_or_skip


def pdf_text(content: bytes) -> str:
	return PdfReader(io.BytesIO(content)).pages[0].extract_text()


class _Shared:
	"""Stands in for a Renderer that is already open: entering gives it back, leaving does not close it."""

	def __init__(self, renderer):
		self.renderer = renderer

	def __enter__(self):
		return self.renderer

	def __exit__(self, *exc):
		return False


class ServiceCase(CertificateCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.renderer_ok = True

	def setUp(self):
		super().setUp()
		renderer_or_skip(self)
		self.addCleanup(self.close_renderer)
		self._renderer = None

	def renderer(self):
		if self._renderer is None:
			self._renderer = service.new_renderer().__enter__()
			# approve / reissue / preview called without a renderer reuse this one browser instead of starting another
			shared = _Shared(self._renderer)
			patcher = mock.patch.object(service, "new_renderer", lambda: shared)
			patcher.start()
			self.addCleanup(patcher.stop)
		return self._renderer

	def close_renderer(self):
		if self._renderer is not None:
			self._renderer.__exit__(None, None, None)
			self._renderer = None

	def draft(self, student=None, correct=18):
		student = student or self.students[0]
		self.finish(student, correct=correct)
		return self.certificate(student).name

	def approve(self, *names, **kwargs):
		return service.approve(list(names), "Administrator", renderer=self.renderer(), **kwargs)

	def row(self, name):
		return frappe.get_doc("Lab Certificate", name)


class TestApprove(ServiceCase):
	def test_approving_draws_the_files_and_stores_them_privately(self):
		name = self.draft()
		result = self.approve(name)
		self.assertEqual((result["approved"], result["failed"]), ([name], []))
		doc = self.row(name)
		self.assertEqual((doc.status, doc.approved_by, doc.revision), ("Approved", "Administrator", 1))
		self.assertIsNotNone(doc.approved_on)
		for field, extension in (("pdf_file", ".pdf"), ("png_file", ".png")):
			file = frappe.get_doc("File", doc.get(field))
			self.assertEqual(file.is_private, 1)
			self.assertTrue(file.file_url.startswith("/private/files/"), file.file_url)
			self.assertTrue(file.file_name.endswith(extension))
			self.assertEqual((file.attached_to_doctype, file.attached_to_name), ("Lab Certificate", name))
		pdf = frappe.get_doc("File", doc.pdf_file).get_content()
		text = pdf_text(pdf)
		self.assertIn("ce.s1", text)
		self.assertIn("Cert Course", text)
		self.assertIn(doc.certificate_id, text)
		self.assertIn("18 / 20", text)
		self.assertNotIn("Specimen", text)
		self.assertTrue(pdf.startswith(b"%PDF"))
		self.assertTrue(frappe.get_doc("File", doc.png_file).get_content().startswith(b"\x89PNG"))

	def test_a_draft_follows_the_current_result_when_approved(self):
		name = self.draft(correct=18)
		frappe.db.set_value("User", self.students[0], "full_name", "Renamed Student")
		self.approve(name)
		self.assertEqual(self.row(name).full_name, "Renamed Student")

	def test_only_a_draft_can_be_approved_and_nothing_is_drawn_twice(self):
		name = self.draft()
		self.approve(name)
		before = self.row(name).pdf_file
		result = self.approve(name)
		self.assertEqual(result["approved"], [])
		self.assertEqual(len(result["failed"]), 1)
		self.assertEqual(self.row(name).pdf_file, before)

	def test_a_student_who_is_no_longer_eligible_is_not_approved_and_stays_a_draft(self):
		name = self.draft(correct=12)
		attempt = self.row(name).final_test_attempt
		answers = frappe.get_all("Lab Test Answer", filters={"parent": attempt, "final_score": 1}, pluck="name")
		with as_user(self.t1):
			for answer in answers[:4]:
				api.override_score(answer, 0, "Reviewed")
		result = self.approve(name)
		self.assertEqual(result["approved"], [])
		self.assertIn("no longer eligible", result["failed"][0]["reason"])
		self.assertEqual(self.row(name).status, "Draft")
		self.assertIsNone(self.row(name).pdf_file)

	def test_one_bad_certificate_does_not_stop_the_batch(self):
		good = self.draft(self.students[0])
		other = self.draft(self.students[1])
		self.approve(other)
		result = self.approve(good, other, "does-not-exist")
		self.assertEqual(result["approved"], [good])
		self.assertEqual({f["name"] for f in result["failed"]}, {other, "does-not-exist"})

	def test_a_missing_browser_is_a_clear_503_and_nothing_is_approved(self):
		from codelab.certificates import render

		name = self.draft()
		with mock.patch.object(render.Renderer, "__enter__", side_effect=render.RendererUnavailable("Install Chromium: playwright install chromium")):
			with self.assertRaises(service.RendererError) as raised:
				service.approve([name], "Administrator")
		self.assertIn("playwright install chromium", str(raised.exception))
		self.assertEqual(raised.exception.http_status_code, 503)
		self.assertEqual(self.row(name).status, "Draft")

	def test_approving_with_email_sends_to_the_student(self):
		name = self.draft()
		with mock.patch("frappe.sendmail") as sendmail:
			result = self.approve(name, email=True)
		self.assertEqual(result["emailed"], [name])
		sendmail.assert_called_once()


class TestRevokeAndReissue(ServiceCase):
	def approved(self, student=None, correct=18):
		name = self.draft(student, correct)
		self.approve(name)
		return name

	def test_revoking_needs_a_reason_and_an_approved_certificate(self):
		name = self.draft()
		with self.assertRaises(service.CertificateError):
			service.revoke(name, "Because", "Administrator")  # a Draft cannot be revoked
		self.approve(name)
		for bad in ("", "   ", None, "x" * 501):
			with self.assertRaises(service.CertificateError):
				service.revoke(name, bad, "Administrator")
		service.revoke(name, "  Issued in error  ", "Administrator")
		doc = self.row(name)
		self.assertEqual((doc.status, doc.revoked_reason, doc.revoked_by), ("Revoked", "Issued in error", "Administrator"))
		self.assertIsNotNone(doc.revoked_on)
		with self.assertRaises(service.CertificateError):
			service.revoke(name, "Again", "Administrator")

	def test_a_revoked_certificate_keeps_its_id_and_cannot_be_reissued_or_approved(self):
		name = self.approved()
		cid = self.row(name).certificate_id
		service.revoke(name, "Issued in error", "Administrator")
		self.assertEqual(self.row(name).certificate_id, cid)
		with self.assertRaises(service.CertificateError):
			service.reissue(name, "Administrator", renderer=self.renderer())
		self.assertEqual(self.approve(name)["approved"], [])

	def test_reissue_keeps_the_id_raises_the_revision_and_replaces_the_files(self):
		name = self.approved(correct=14)
		before = self.row(name)
		old_files = (before.pdf_file, before.png_file)
		answers = frappe.get_all("Lab Test Answer", filters={"parent": before.final_test_attempt, "final_score": 0}, pluck="name")
		with as_user(self.t1):
			for answer in answers[:3]:
				api.override_score(answer, 1, "Marked wrongly")
		self.assertEqual(self.row(name).marks_obtained, 14)  # an Approved certificate does not change by itself
		result = service.reissue(name, "Administrator", renderer=self.renderer())
		after = self.row(name)
		self.assertEqual((result.certificate_id, after.certificate_id, after.revision, after.status), (before.certificate_id, before.certificate_id, 2, "Approved"))
		self.assertEqual((after.marks_obtained, after.band), (17, "Distinction"))
		self.assertNotIn(after.pdf_file, old_files)
		for old in old_files:
			self.assertFalse(frappe.db.exists("File", old))
		self.assertIn("17 / 20", pdf_text(frappe.get_doc("File", after.pdf_file).get_content()))
		service.reissue(name, "Administrator", renderer=self.renderer())
		self.assertEqual(self.row(name).revision, 3)

	def test_reissue_is_for_approved_certificates_only(self):
		name = self.draft()
		with self.assertRaises(service.CertificateError):
			service.reissue(name, "Administrator", renderer=self.renderer())

	def test_reissue_refuses_when_the_student_is_no_longer_eligible(self):
		name = self.approved(correct=12)
		attempt = self.row(name).final_test_attempt
		answers = frappe.get_all("Lab Test Answer", filters={"parent": attempt, "final_score": 1}, pluck="name")
		with as_user(self.t1):
			for answer in answers[:4]:
				api.override_score(answer, 0, "Reviewed")
		with self.assertRaises(service.CertificateError):
			service.reissue(name, "Administrator", renderer=self.renderer())
		after = self.row(name)
		self.assertEqual((after.revision, after.marks_obtained), (1, 12))

	def test_a_failed_reissue_changes_nothing(self):
		name = self.approved()
		before = self.row(name)
		with mock.patch("codelab.certificates.service.generate_files", side_effect=RuntimeError("boom")):
			with self.assertRaises(RuntimeError):
				service.reissue(name, "Administrator", renderer=self.renderer())
		after = self.row(name)
		self.assertEqual((after.revision, after.pdf_file), (before.revision, before.pdf_file))
		self.assertFalse(frappe.flags.get("codelab_certificate_reissue"))


class TestEmail(ServiceCase):
	def approved(self):
		name = self.draft()
		self.approve(name)
		return name

	def test_an_approved_certificate_is_sent_with_the_pdf_attached(self):
		name = self.approved()
		with mock.patch("frappe.sendmail") as sendmail:
			result = service.send_email(name)
		self.assertEqual(result, {"sent": True, "to": self.students[0]})
		kwargs = sendmail.call_args.kwargs
		self.assertEqual(kwargs["recipients"], [self.students[0]])
		self.assertIn("Cert Course", kwargs["subject"])
		self.assertIn("ce.s1", kwargs["message"])
		self.assertIn(f"/verify/{self.row(name).certificate_id}", kwargs["message"])
		attachment = kwargs["attachments"][0]
		self.assertTrue(attachment["fname"].endswith(".pdf"))
		self.assertTrue(attachment["fcontent"].startswith(b"%PDF"))
		self.assertIsNotNone(self.row(name).emailed_on)

	def test_a_draft_or_revoked_certificate_is_never_emailed(self):
		draft = self.draft(self.students[1])
		with mock.patch("frappe.sendmail") as sendmail:
			with self.assertRaises(service.CertificateError):
				service.send_email(draft)
			approved = self.approved()
			service.revoke(approved, "Issued in error", "Administrator")
			with self.assertRaises(service.CertificateError):
				service.send_email(approved)
			self.assertEqual(self.approve(draft, email=True)["emailed"], [draft])  # approval itself may email, once approved
		self.assertEqual(sendmail.call_count, 1)

	def test_a_student_without_an_email_address_is_skipped(self):
		name = self.approved()
		frappe.db.set_value("User", self.students[0], "email", "")
		with mock.patch("frappe.sendmail") as sendmail:
			self.assertEqual(service.send_email(name), {"sent": False, "skipped": "no email address"})
		sendmail.assert_not_called()

	def test_names_in_the_email_are_escaped(self):
		name = self.approved()
		frappe.db.set_value("Lab Certificate", name, "full_name", "<b>Eve</b>")
		subject, body = service.render_email(self.row(name))
		self.assertNotIn("<b>Eve</b>", body)
		self.assertIn("&lt;b&gt;Eve&lt;/b&gt;", body)


class TestFileAccess(ServiceCase):
	def test_the_private_files_cannot_be_opened_through_frappes_own_file_routes_by_other_students(self):
		name = self.draft(self.students[0])
		self.approve(name)
		doc = self.row(name)
		for field in ("pdf_file", "png_file"):
			file = frappe.get_doc("File", doc.get(field))
			self.assertEqual(file.is_private, 1)
			for user in (self.students[0], self.students[1], self.t2):
				with as_user(user):
					self.assertFalse(file.has_permission("read"), (field, user))  # only the certificate API hands them out
			with as_user(self.t1):
				self.assertTrue(file.has_permission("read"))  # a teacher of the class may read it, like the certificate itself

	def test_file_content_gives_the_pdf_and_the_png_and_nothing_for_a_draft(self):
		name = self.draft()
		with self.assertRaises(frappe.DoesNotExistError):
			service.file_content(self.row(name), "pdf")
		self.approve(name)
		file_name, content, mime = service.file_content(self.row(name), "pdf")
		self.assertEqual((file_name, mime), ("ce.s1 - Cert Course.pdf", "application/pdf"))
		self.assertTrue(content.startswith(b"%PDF"))
		self.assertEqual(service.file_content(self.row(name), "png")[2], "image/png")
