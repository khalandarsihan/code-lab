"""Stage 6: teachers see only a display name and a username; practice accounts stay out of real numbers; the per-institute export."""

import io
import json
import zipfile

import frappe
from frappe.tests.utils import FrappeTestCase

from codelab import api
from codelab import institutes as inst
from codelab.certificates import api as certificate_api
from codelab.tests.test_permissions import make_attempt, make_progress
from codelab.tests.utils import as_user, make_class, make_institute, make_lesson, make_member, make_person, make_test, prepare


def call(user, fn, *args, **kwargs):
	with as_user(user):
		return fn(*args, **kwargs)


def set_name(user, first, last=""):
	doc = frappe.get_doc("User", user)
	doc.first_name, doc.last_name = first, last
	doc.save(ignore_permissions=True)  # full_name is worked out on save


def sent():
	r = frappe.local.response
	return r.get("filename"), r.get("filecontent"), r.get("content_type")


class PrivacyCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.A = make_institute("PV-A", "Privacy A")
		cls.B = make_institute("PV-B", "Privacy B")
		cls.admin = make_person("pv.admin@codelab.test", cls.A, inst.INSTITUTE_ADMIN)
		cls.admin_b = make_person("pv.admin.b@codelab.test", cls.B, inst.INSTITUTE_ADMIN)
		cls.teacher = make_person("pv.teacher@codelab.test", cls.A, inst.TEACHER)
		cls.s1 = make_person("pv.real.one@codelab.test", cls.A, inst.STUDENT)
		cls.s2 = make_person("pv.real.two@codelab.test", cls.A, inst.STUDENT)
		cls.intern = make_person("pv.intern@codelab.test", cls.A, inst.STUDENT, is_practice=1, note="Intern, practice only")
		set_name(cls.s2, "عائشة", "الأحمد")
		cls.lesson = make_lesson("pv-lesson")
		cls.cls = make_class("PV 6A", cls.teacher, [cls.s1, cls.s2, cls.intern], institute=cls.A)
		cls.practice_cls = make_class("PV interns", cls.teacher, [], institute=cls.A, is_practice=1)
		cls.attempt = make_attempt(cls.s1, cls.lesson)
		make_progress(cls.s1, cls.lesson)
		make_progress(cls.intern, cls.lesson)
		cls.test = make_test(cls.teacher, [cls.cls], title="PV test").name
		other = make_person("pv.other@codelab.test", cls.B, inst.STUDENT)
		cls.other_attempt = make_attempt(other, cls.lesson)


class TestNoEmailsForTeachers(PrivacyCase):
	EMAILS = ("pv.real.one@codelab.test", "pv.real.two@codelab.test", "pv.intern@codelab.test")

	def assertNoEmail(self, payload):
		text = json.dumps(payload, default=str, ensure_ascii=False)
		for email in self.EMAILS:
			self.assertNotIn(email, text)

	def test_every_member_has_a_username(self):
		for user in (self.s1, self.s2, self.intern, self.teacher, self.admin):
			self.assertTrue(frappe.db.get_value("User", user, "username"))
		before = frappe.db.get_value("User", self.s1, "username")
		self.assertEqual(inst.ensure_username(self.s1), before)  # never changes one that exists
		usernames = frappe.get_all("User", filters={"name": ["in", [self.s1, self.s2, self.intern]]}, pluck="username")
		self.assertEqual(len(set(usernames)), 3)

	def test_the_class_views_carry_names_and_usernames_only(self):
		with as_user(self.teacher):
			overview = api.get_class_overview(self.cls)
			page = api.get_class_page(self.cls)
			heatmap = api.get_class_heatmap(self.cls)
			classes = api.get_my_classes()
		for payload in (overview, page, heatmap, classes):
			self.assertNoEmail(payload)
		self.assertEqual({s["user"] for s in overview["students"]}, {inst.handle_for(u) for u in (self.s1, self.s2, self.intern)})
		self.assertIn("عائشة الأحمد", {s["full_name"] for s in overview["students"]})  # the display name, in Arabic

	def test_attempts_tests_and_certificates_too(self):
		handle = inst.handle_for(self.s1)
		with as_user(self.teacher):
			self.assertNoEmail(api.get_student_attempts(self.cls, handle))
			self.assertNoEmail(api.get_attempt_code(self.attempt.name))
			self.assertNoEmail(api.get_test_results(self.test))
			self.assertNoEmail(api.export_results_csv(self.test))
			self.assertNoEmail(api.get_heatmap_cell(self.cls, handle, self.lesson, "task1"))
			self.assertNoEmail(certificate_api.list_certificates())
			self.assertNoEmail(certificate_api.get_class_certificates(self.cls))

	def test_the_page_can_send_back_a_username_and_it_is_still_checked_against_the_class(self):
		with as_user(self.teacher):
			self.assertEqual(api.get_student_attempts(self.cls, inst.handle_for(self.s1))[0]["lesson_id"], self.lesson)
			stranger = make_person("pv.stranger@codelab.test", self.A, inst.STUDENT)
			with self.assertRaises(frappe.DoesNotExistError):
				api.get_student_attempts(self.cls, inst.handle_for(stranger))  # a student of the institute, but not of this class
			with self.assertRaises(frappe.DoesNotExistError):
				api.get_student_attempts(self.cls, "no_such_username")

	def test_a_teacher_cannot_list_the_institutes_people_or_their_emails(self):
		for fn in (api.list_memberships, api.get_institute_admin_overview):
			with self.assertRaises(frappe.PermissionError):
				call(self.teacher, fn)

	def test_the_institute_admin_does_see_the_account(self):
		rows = call(self.admin, api.list_memberships, "Student")
		self.assertIn("pv.real.one@codelab.test", {r["user"] for r in rows})


class TestPracticeAccounts(PrivacyCase):
	def test_usage_counts_keep_practice_apart(self):
		row = next(r for r in call("Administrator", api.list_institutes) if r["name"] == self.A)
		self.assertGreaterEqual(row["counts"]["practice_students"], 1)
		self.assertGreaterEqual(row["counts"]["practice_classes"], 1)
		self.assertGreaterEqual(row["counts"]["students"], 2)

	def test_a_class_s_completion_counts_real_students_only(self):
		roster_all = inst.class_roster([self.cls])[self.cls]
		roster_real = inst.class_roster([self.cls], real_only=True)[self.cls]
		self.assertIn(self.intern, roster_all)
		self.assertNotIn(self.intern, roster_real)
		self.assertEqual(set(roster_real), {self.s1, self.s2})
		shown = {c["name"]: c for c in call(self.teacher, api.get_my_classes)}
		self.assertEqual(shown[self.cls]["student_count"], 3)  # the teacher still sees everyone in the class
		self.assertTrue(shown[self.practice_cls]["is_practice"])

	def test_the_institute_wide_eligibility_report_leaves_practice_classes_out(self):
		with as_user(self.admin):
			names = {c["name"] for c in certificate_api.get_certificate_overview()["classes"]}
		self.assertIn(self.cls, names)
		self.assertNotIn(self.practice_cls, names)
		with as_user(self.admin):
			certificate_api.get_class_certificates(self.practice_cls)  # but one can be asked for by name

	def test_practice_students_are_not_peers_in_class_statistics(self):
		from codelab import institutes

		peers = {s for students in institutes.class_roster([self.cls], real_only=True).values() for s in students}
		self.assertNotIn(self.intern, peers)


class TestExport(PrivacyCase):
	def export(self, user, fmt="json", institute=None):
		with as_user(user):
			api.export_institute_data(fmt, institute)
		return sent()

	def test_an_institute_admin_exports_their_own_institute_as_json(self):
		name, content, mime = self.export(self.admin)
		self.assertTrue(name.startswith("PV-A-") and name.endswith(".json"))
		self.assertEqual(mime, "application/json")
		data = json.loads(content)
		self.assertEqual(data["institute"]["code"], "PV-A")
		people = {m["email"]: m for m in data["memberships"]}
		self.assertIn("pv.real.one@codelab.test", people)
		self.assertEqual(people["pv.intern@codelab.test"]["is_practice"], 1)
		self.assertEqual(people["pv.intern@codelab.test"]["note"], "Intern, practice only")
		self.assertNotIn("pv.other@codelab.test", json.dumps(data))  # nothing of institute B
		self.assertIn(self.attempt.name, {a["name"] for a in data["task_attempts"]})
		self.assertNotIn(self.other_attempt.name, {a["name"] for a in data["task_attempts"]})
		self.assertTrue(any(c["title"] == "PV 6A" and len(c["students"]) == 3 for c in data["classes"]))
		self.assertTrue(any(t["title"] == "PV test" and t["items"] for t in data["tests"]))
		self.assertIn("عائشة الأحمد", {m["full_name"] for m in data["memberships"]})
		for secret in ("password", "pwd", "hash"):
			self.assertNotIn(f'"{secret}', json.dumps(data).lower())

	def test_the_csv_export_is_a_zip_with_one_file_per_part(self):
		name, content, mime = self.export(self.admin, "csv")
		self.assertTrue(name.endswith(".zip"))
		with zipfile.ZipFile(io.BytesIO(content)) as z:
			self.assertEqual(set(z.namelist()), {f"{p}.csv" for p in ("institute", "memberships", "classes", "tests", "test_attempts", "task_attempts", "task_progress", "certificates", "audit_log")})
			text = z.read("memberships.csv").decode("utf-8")
		self.assertTrue(text.startswith("﻿"))
		self.assertIn("عائشة الأحمد", text)
		self.assertNotIn("pv.other@codelab.test", text)

	def test_formulas_in_names_are_neutralised_in_csv(self):
		student = make_person("pv.formula@codelab.test", self.A, inst.STUDENT)
		set_name(student, "=SUM(A1)")
		_n, content, _m = self.export(self.admin, "csv")
		with zipfile.ZipFile(io.BytesIO(content)) as z:
			text = z.read("memberships.csv").decode("utf-8")
		self.assertIn("'=SUM(A1)", text)

	def test_who_may_export(self):
		for user in (self.teacher, self.s1):
			with self.assertRaises(frappe.PermissionError):
				self.export(user)
		with self.assertRaises(frappe.DoesNotExistError):
			self.export(self.admin, "json", self.B)  # another institute's admin cannot ask for it
		name, content, _m = self.export("Administrator", "json", self.B)
		self.assertEqual(json.loads(content)["institute"]["code"], "PV-B")
		self.assertNotIn("pv.real.one@codelab.test", content.decode())
		with self.assertRaises(frappe.ValidationError):
			self.export(self.admin, "xml")

	def test_every_export_is_in_the_audit_log(self):
		before = frappe.db.count("Lab Audit Log", {"institute": self.A, "action": "data exported"})
		self.export(self.admin, "csv")
		self.assertEqual(frappe.db.count("Lab Audit Log", {"institute": self.A, "action": "data exported"}), before + 1)
