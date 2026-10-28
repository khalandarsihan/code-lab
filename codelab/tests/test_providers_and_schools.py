"""The certificate provider (who signs every certificate), a school's own signatory and logo (uploaded in the app), the Hira and school
institutes, and moving a class between institutes."""

import base64
import io

import frappe
from frappe.tests.utils import FrappeTestCase
from PIL import Image

from codelab import api
from codelab import institutes as inst
from codelab.certificates import seed, service
from codelab.institute_move import move_class, plan_move
from codelab.tests.test_permissions import make_attempt
from codelab.tests.utils import (
	as_user,
	make_class,
	make_institute,
	make_lesson,
	make_organisation,
	make_person,
	make_test,
	prepare,
)


def png(width=200, height=80, colour=(10, 20, 120, 255), mode="RGBA") -> bytes:
	out = io.BytesIO()
	Image.new(mode, (width, height), colour[: 4 if mode == "RGBA" else 3]).save(out, "PNG")
	return out.getvalue()


def b64(content: bytes) -> str:
	return base64.b64encode(content).decode()


def file_url_exists(url) -> bool:
	return bool(url) and bool(frappe.db.exists("File", {"file_url": url}))


class ProviderCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.A = make_institute("PS-A", "Provider School A")
		cls.B = make_institute("PS-B", "Provider School B")
		cls.admin_a = make_person("ps.admin.a@codelab.test", cls.A, inst.INSTITUTE_ADMIN)
		cls.teacher = make_person("ps.teacher@codelab.test", cls.A, inst.TEACHER)


class TestProviderSettings(ProviderCase):
	def settings(self):
		return frappe.get_doc("Lab Certificate Settings")

	def test_the_provider_is_seeded_once_and_never_overwritten(self):
		seed.ensure_provider()
		doc = self.settings()
		self.assertEqual((doc.provider_name, doc.provider_signatory_name), ("Hira Computing Systems", "Khalandar Sihan"))
		self.assertEqual(doc.provider_signatory_title, "Lead Instructor & Program Coordinator")
		self.assertTrue(file_url_exists(doc.provider_signature_image))
		self.assertEqual(frappe.db.get_value("File", {"file_url": doc.provider_signature_image}, "is_private"), 1)  # a signature is private
		self.addCleanup(frappe.db.set_single_value, "Lab Certificate Settings", "provider_signatory_name", "Khalandar Sihan")
		frappe.db.set_single_value("Lab Certificate Settings", "provider_signatory_name", "Someone Chosen")
		frappe.clear_cache(doctype="Lab Certificate Settings")
		self.assertFalse(seed.ensure_provider())
		self.assertEqual(self.settings().provider_signatory_name, "Someone Chosen")
		files = frappe.db.count("File", {"attached_to_doctype": "Lab Certificate Settings"})
		seed.ensure_provider()
		self.assertEqual(frappe.db.count("File", {"attached_to_doctype": "Lab Certificate Settings"}), files)  # no second copy

	def test_the_renderer_gets_the_provider_and_the_schools_signatory_apart(self):
		seed.ensure_provider()
		frappe.db.set_single_value("Lab Certificate Settings", "provider_signatory_name", "Khalandar Sihan")
		frappe.clear_cache(doctype="Lab Certificate Settings")
		org = make_organisation("Signing Academy", signatory_name="Dr. Principal", signatory_title="Principal")
		provider = service.provider_for_render()
		school = service.organisation_for_render(org)
		self.assertEqual((provider.name, provider.signatory_name), ("Hira Computing Systems", "Khalandar Sihan"))
		self.assertTrue(provider.signature)
		self.assertEqual((school.signatory_name, school.signatory_title), ("Dr. Principal", "Principal"))

	def test_orgs_that_listed_the_provider_as_their_own_signatory_lose_it_and_others_keep_theirs(self):
		seed.ensure_provider()
		same = make_organisation("Same Person Academy", signatory_name="Khalandar Sihan", signatory_title="Lead Instructor & Program Coordinator")
		other = make_organisation("Other Person Academy", signatory_name="A. Principal", signatory_title="Principal")
		self.assertGreaterEqual(seed.clear_provider_as_school_signatory(), 1)
		self.assertFalse(frappe.db.get_value("Lab Organisation", same, "signatory_name"))
		self.assertEqual(frappe.db.get_value("Lab Organisation", other, "signatory_name"), "A. Principal")
		self.assertEqual(seed.clear_provider_as_school_signatory(), 0)  # nothing more to do

	def test_a_school_does_not_need_a_signatory(self):
		org = frappe.get_doc({"doctype": "Lab Organisation", "title": "No Principal Yet", "accent_primary": "#112233", "accent_secondary": "#445566"}).insert(ignore_permissions=True)
		self.assertFalse(org.signatory_name)


class TestHiraAndSchools(ProviderCase):
	def test_the_default_institute_is_renamed_only_if_it_still_has_the_first_name(self):
		default = inst.default_institute()
		old = frappe.db.get_value("Lab Institute", default, "title")
		try:
			frappe.db.set_value("Lab Institute", default, "title", inst.LEGACY_DEFAULT_TITLE)
			self.assertTrue(inst.set_up_hira_and_schools()["renamed"])
			self.assertEqual(frappe.db.get_value("Lab Institute", default, "title"), "Hira Computing Systems")
			frappe.db.set_value("Lab Institute", default, "title", "A name someone chose")
			self.assertFalse(inst.set_up_hira_and_schools()["renamed"])
			self.assertEqual(frappe.db.get_value("Lab Institute", default, "title"), "A name someone chose")
		finally:
			frappe.db.set_value("Lab Institute", default, "title", old)

	def test_the_two_existing_schools_become_institutes_linked_to_their_look_and_it_is_repeatable(self):
		seed.ensure_organisations()
		first = inst.set_up_hira_and_schools()
		self.assertEqual(sorted(first["created"] + [c for c in ("AFWAN", "TECHETHICA") if c not in first["created"]]), ["AFWAN", "TECHETHICA"])
		for code, title in inst.SCHOOLS:
			self.assertEqual(frappe.db.get_value("Lab Institute", code, "title"), title)
			self.assertEqual(frappe.db.get_value("Lab Organisation", frappe.db.get_value("Lab Institute", code, "certificate_organisation"), "title"), title)
		self.assertEqual(inst.set_up_hira_and_schools()["created"], [])
		self.assertEqual(frappe.db.count("Lab Institute", {"code": "AFWAN"}), 1)


class TestUploads(ProviderCase):
	def upload(self, user, kind, content, institute=None):
		with as_user(user):
			return api.upload_institute_image(kind, b64(content), institute)

	def test_an_institute_admin_uploads_the_logo_and_certificates_use_it(self):
		out = self.upload(self.admin_a, "logo", png())
		org = frappe.db.get_value("Lab Institute", self.A, "certificate_organisation")
		self.assertEqual(frappe.db.get_value("Lab Organisation", org, "logo"), out["url"])
		self.assertEqual(frappe.db.get_value("File", {"file_url": out["url"]}, "is_private"), 0)
		self.assertTrue(service.organisation_for_render(org).logo.startswith(b"\x89PNG"))
		with as_user(self.admin_a):
			self.assertEqual(api.get_institute()["branding"]["logo"], out["url"])

	def test_the_schools_signature_is_for_the_platform_admin_and_certificates_pull_it(self):
		with self.assertRaises(frappe.PermissionError):
			self.upload(self.admin_a, "signature", png())
		with self.assertRaises(frappe.PermissionError):
			self.upload(self.teacher, "logo", png())
		out = self.upload("Administrator", "signature", png(300, 120), self.A)
		org = frappe.db.get_value("Lab Institute", self.A, "certificate_organisation")
		self.assertEqual(frappe.db.get_value("File", {"file_url": out["url"]}, "is_private"), 1)
		with as_user("Administrator"):
			api.save_institute({"branding": {"signatory_name": "Dr. Principal", "signatory_title": "Principal"}}, self.A)
		school = service.organisation_for_render(org)
		self.assertEqual((school.signatory_name, bool(school.signature)), ("Dr. Principal", True))

	def test_only_a_real_small_png_is_accepted(self):
		jpeg = io.BytesIO()
		Image.new("RGB", (100, 50), (1, 2, 3)).save(jpeg, "JPEG")
		for label, content in (
			("a JPEG", jpeg.getvalue()),
			("text", b"not an image at all"),
			("a PNG header with nothing after it", b"\x89PNG\r\n\x1a\n" + b"x" * 40),
			("too many pixels", png(2500, 100)),
			("too few pixels", png(8, 8)),
			("too large a file", png(2000, 2000, mode="RGBA") + b"0" * 1_000_001),
		):
			with self.assertRaises(frappe.ValidationError, msg=label):
				self.upload(self.admin_a, "logo", content)
		with self.assertRaises(frappe.ValidationError):
			with as_user(self.admin_a):
				api.upload_institute_image("logo", "###not base64###")
		with self.assertRaises(frappe.ValidationError):
			with as_user(self.admin_a):
				api.upload_institute_image("banner", b64(png()))

	def test_a_new_upload_replaces_and_deletes_the_old_file_and_remove_clears_it(self):
		first = self.upload(self.admin_a, "logo", png(210, 70))
		second = self.upload(self.admin_a, "logo", png(220, 70))
		self.assertNotEqual(first["url"], second["url"])
		self.assertFalse(file_url_exists(first["url"]))
		self.assertTrue(file_url_exists(second["url"]))
		with as_user(self.admin_a):
			api.remove_institute_image("logo")
		org = frappe.db.get_value("Lab Institute", self.A, "certificate_organisation")
		self.assertFalse(frappe.db.get_value("Lab Organisation", org, "logo"))
		self.assertFalse(file_url_exists(second["url"]))

	def test_an_institute_admin_cannot_upload_for_another_institute(self):
		with self.assertRaises(frappe.DoesNotExistError):
			self.upload(self.admin_a, "logo", png(), self.B)

	def test_an_institute_without_a_certificate_look_gets_one_when_its_first_image_arrives(self):
		code = make_institute("PS-NEW", "Brand New School")
		self.assertFalse(frappe.db.get_value("Lab Institute", code, "certificate_organisation"))
		self.upload("Administrator", "logo", png(), code)
		self.assertTrue(frappe.db.get_value("Lab Institute", code, "certificate_organisation"))

	def test_the_provider_is_changed_and_signed_in_the_app_by_the_platform_admin_only(self):
		seed.ensure_provider()
		with as_user("Administrator"):
			out = api.save_certificate_provider("Hira Computing Systems", "K. Sihan", "Founder")
			self.assertEqual((out["signatory_name"], out["signatory_title"]), ("K. Sihan", "Founder"))
			url = api.upload_provider_signature(b64(png(300, 120)))["url"]
			self.assertEqual(api.get_certificate_provider()["signature_image"], url)
			self.assertTrue(service.provider_for_render().signature)
			api.remove_provider_signature()
			self.assertIsNone(service.provider_for_render().signature)
		for user in (self.admin_a, self.teacher):
			for call in (api.get_certificate_provider, lambda: api.save_certificate_provider("x", "y"), lambda: api.upload_provider_signature(b64(png()))):
				with self.assertRaises(frappe.PermissionError):
					with as_user(user):
						call()
		seed.ensure_provider()  # leave the settings as they were seeded for the other tests
		frappe.db.set_single_value("Lab Certificate Settings", "provider_signatory_name", "Khalandar Sihan")
		frappe.db.set_single_value("Lab Certificate Settings", "provider_signatory_title", "Lead Instructor & Program Coordinator")
		frappe.clear_cache(doctype="Lab Certificate Settings")

	def test_the_audit_log_records_uploads_without_the_image(self):
		self.upload(self.admin_a, "logo", png())
		line = frappe.get_all("Lab Audit Log", filters={"institute": self.A, "action": "institute logo uploaded"}, fields=["detail", "subject"], limit=1)[0]
		self.assertFalse(line.detail)


class TestMovingAClass(ProviderCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.src = make_institute("PS-SRC", "Moving From")
		cls.dst = make_institute("PS-DST", "Moving To")
		cls.lesson = make_lesson("ps-lesson")

	def build(self, suffix):
		teacher = make_person(f"ps.mt.{suffix}@codelab.test", self.src, inst.TEACHER)
		stay = make_person(f"ps.ms.{suffix}@codelab.test", self.src, inst.STUDENT)
		go = make_person(f"ps.mg.{suffix}@codelab.test", self.src, inst.STUDENT)
		moving = make_class(f"Moving {suffix}", teacher, [stay, go], institute=self.src)
		other = make_class(f"Staying {suffix}", teacher, [stay], institute=self.src)
		return teacher, stay, go, moving, other

	def test_a_dry_run_writes_nothing_and_says_what_would_move(self):
		teacher, stay, go, moving, _other = self.build("dry")
		test = make_test(teacher, [moving], title="Moves with the class").name
		out = move_class(moving, self.dst)
		self.assertFalse(out["done"])
		self.assertEqual((out["from"], out["to"], out["tests"]), (self.src, self.dst, [test]))
		self.assertEqual(out["students_leaving_the_old_institute"], [go])  # `stay` is also on another class of the old institute
		self.assertEqual(frappe.db.get_value("Lab Class", moving, "institute"), self.src)
		self.assertFalse(inst.has_membership_in(go, self.dst, inst.STUDENT))

	def test_applying_moves_the_class_its_people_its_test_and_certificates_and_a_repeat_changes_nothing(self):
		teacher, stay, go, moving, other = self.build("apply")
		test = make_test(teacher, [moving], title="Moves too").name
		attempt = make_attempt(go, self.lesson)
		stay_attempt = make_attempt(stay, self.lesson)
		out = move_class(moving, self.dst, dry_run=False)
		self.assertTrue(out["done"])
		self.assertEqual(frappe.db.get_value("Lab Class", moving, "institute"), self.dst)
		self.assertEqual(frappe.db.get_value("Lab Test", test, "institute"), self.dst)
		for user in (stay, go):
			self.assertTrue(inst.has_membership_in(user, self.dst, inst.STUDENT))
			self.assertTrue(inst.has_membership_in(user, self.src, inst.STUDENT))  # the old membership stays unless asked
		self.assertTrue(inst.has_membership_in(teacher, self.dst, inst.TEACHER))
		self.assertEqual(frappe.db.get_value("Lab Task Attempt", attempt.name, "institute"), self.dst)  # `go` moved out entirely
		self.assertEqual(frappe.db.get_value("Lab Task Attempt", stay_attempt.name, "institute"), self.src)  # `stay` is still on another class there
		self.assertEqual(frappe.db.get_value("Lab Class", other, "institute"), self.src)
		self.assertEqual(inst.class_roster([moving])[moving], [stay, go])
		again = move_class(moving, self.dst, dry_run=False)
		self.assertTrue(again["already_there"])
		self.assertFalse(again["done"])
		for institute in (self.src, self.dst):
			self.assertGreaterEqual(frappe.db.count("Lab Audit Log", {"institute": institute, "action": "class moved"}), 1)

	def test_end_old_memberships_only_ends_those_of_people_who_left_the_old_institute_entirely(self):
		teacher, stay, go, moving, _other = self.build("end")
		move_class(moving, self.dst, dry_run=False, end_old_memberships=True)
		self.assertFalse(inst.has_membership_in(go, self.src, inst.STUDENT))
		self.assertTrue(inst.has_membership_in(stay, self.src, inst.STUDENT))
		self.assertTrue(inst.has_membership_in(teacher, self.src, inst.TEACHER))  # still teaches the other class there

	def test_a_test_shared_with_another_class_stops_the_move_and_nothing_is_left_half_moved(self):
		teacher, _stay, go, moving, other = self.build("shared")
		make_test(teacher, [moving, other], title="Shared test")
		out = move_class(moving, self.dst, dry_run=False)
		self.assertFalse(out["done"])
		self.assertTrue(out["problems"])
		self.assertEqual(frappe.db.get_value("Lab Class", moving, "institute"), self.src)
		self.assertFalse(inst.has_membership_in(go, self.dst, inst.STUDENT))

	def test_an_unknown_class_or_institute_is_refused(self):
		with self.assertRaises(frappe.ValidationError):
			plan_move("NO-SUCH-CLASS", self.dst)
		_t, _s, _g, moving, _o = self.build("unknown")
		with self.assertRaises(frappe.ValidationError):
			plan_move(moving, "NO-SUCH-INSTITUTE")
