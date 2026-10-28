"""Stage 5: bulk account creation from a CSV: preview, all-or-nothing import, usernames, matching rules, idempotency, passwords."""

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils.password import check_password

from codelab import api
from codelab import institutes as inst
from codelab.accounts import must_change_password
from codelab.tests.utils import as_user, make_class, make_institute, make_person, make_user, prepare

HEADER = "full_name,role,username,email,existing_username,class\n"


def run(user, csv, **kw):
	with as_user(user):
		return api.run_roster_import(csv, **kw)


def preview(user, csv, **kw):
	with as_user(user):
		return api.preview_roster_import(csv, **kw)


def users_count():
	return frappe.db.count("User")


def memberships_count():
	return frappe.db.count("Lab Institute Membership")


class ImportCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.A = make_institute("RI-A", "Import A")
		cls.B = make_institute("RI-B", "Import B")
		cls.admin_a = make_person("ri.admin.a@codelab.test", cls.A, inst.INSTITUTE_ADMIN)
		cls.admin_b = make_person("ri.admin.b@codelab.test", cls.B, inst.INSTITUTE_ADMIN)
		cls.teacher_a = make_person("ri.teacher.a@codelab.test", cls.A, inst.TEACHER)
		cls.student_a = make_person("ri.student.a@codelab.test", cls.A, inst.STUDENT)
		cls.lead = make_person("ri.lead@codelab.test", cls.A, inst.TEACHER)
		cls.class_a = make_class("Import 6A", cls.lead, [], institute=cls.A)
		cls.class_b_lead = make_person("ri.lead.b@codelab.test", cls.B, inst.TEACHER)
		cls.class_b = make_class("Import 6A", cls.class_b_lead, [], institute=cls.B)  # the same title in another institute


class TestPreview(ImportCase):
	def test_the_preview_writes_nothing_and_shows_what_would_happen(self):
		before = (users_count(), memberships_count())
		out = preview(self.admin_a, HEADER + "Asha Verma,Student,,,,Import 6A\nMr Khan,Teacher,,,,Import 6A\n")
		self.assertEqual((users_count(), memberships_count()), before)
		self.assertTrue(out["can_import"])
		self.assertEqual([(r["action"], r["username"]) for r in out["rows"]], [("create", "st_asha"), ("create", "te_mr")])
		self.assertEqual(out["counts"]["create"], 2)
		self.assertNotIn("temporary_password", str(out))

	def test_errors_are_listed_with_line_numbers_and_block_the_import(self):
		out = preview(self.admin_a, HEADER + "Good One,Student,,,,Import 6A\nBad Role,Pilot,,,,\nNo Class,Student,,,,Nowhere\n")
		self.assertFalse(out["can_import"])
		text = "\n".join(out["problems"])
		self.assertIn("Line 3", text)
		self.assertIn("Line 4", text)
		self.assertIn("There is no class Nowhere", text)

	def test_duplicates_in_the_file_and_already_existing_people_are_shown(self):
		out = preview(self.admin_a, HEADER + f"Same,Student,,{self.student_a},,\nTwo,Student,dup.one,,,\nThree,Student,dup.one,,,\n")
		self.assertTrue(any("already appears on line 3" in p for p in out["problems"]))


class TestImport(ImportCase):
	def test_accounts_memberships_classes_and_one_time_passwords(self):
		csv = HEADER + "Nadia Import,Student,,,,Import 6A\nOmar Import,Student,,,,Import 6A\nTariq Import,Teacher,,,,Import 6A\nNoClass Person,Student,,,,\n"
		out = run(self.admin_a, csv)
		self.assertTrue(out["done"])
		by_name = {c["full_name"]: c for c in out["created"]}
		self.assertEqual(set(by_name), {"Nadia Import", "Omar Import", "Tariq Import", "NoClass Person"})
		nadia = by_name["Nadia Import"]
		self.assertEqual(nadia["username"], "st_nadia")
		self.assertEqual(by_name["Tariq Import"]["username"], "te_tariq")
		self.assertGreaterEqual(len(nadia["temporary_password"]), 10)
		# the passwords work for sign-in by username, and must be changed
		user = nadia["user"]
		self.assertEqual(check_password(user, nadia["temporary_password"]), user)
		self.assertTrue(must_change_password(user))
		# memberships and rosters
		self.assertTrue(inst.has_membership_in(user, self.A, inst.STUDENT))
		self.assertEqual(frappe.db.get_value("Lab Institute Membership", {"user": user}, "is_practice"), 0)
		roster = inst.class_roster([self.class_a])[self.class_a]
		self.assertIn(user, roster)
		self.assertIn(by_name["Tariq Import"]["user"], frappe.get_all("Lab Class Teacher", filters={"parent": self.class_a}, pluck="teacher"))
		self.assertEqual(inst.class_roster([self.class_b])[self.class_b], [])  # the other institute's class of the same title is untouched
		# the audit line has counts, never a name or a password
		line = frappe.get_all("Lab Audit Log", filters={"institute": self.A, "action": "roster imported"}, fields=["detail"], order_by="creation desc", limit=1)[0]
		self.assertIn("4 accounts created", line.detail)
		for secret in [c["temporary_password"] for c in out["created"]] + ["Nadia"]:
			self.assertNotIn(secret, line.detail)

	def test_importing_the_same_file_again_creates_nothing(self):
		csv = HEADER + "Layla Twice,Student,,,,Import 6A\nSami Twice,Teacher,,,,Import 6A\n"
		first = run(self.admin_a, csv)
		self.assertEqual(len(first["created"]), 2)
		before = (users_count(), memberships_count(), frappe.db.count("Lab Class Student"), frappe.db.count("Lab Class Teacher"))
		again = run(self.admin_a, csv)
		self.assertEqual(again["created"], [])
		self.assertFalse(again["done"])  # nothing to do
		self.assertEqual({r["action"] for r in again["rows"]}, {"skip"})
		self.assertEqual((users_count(), memberships_count(), frappe.db.count("Lab Class Student"), frappe.db.count("Lab Class Teacher")), before)

	def test_a_file_with_one_bad_row_creates_nothing(self):
		before = (users_count(), memberships_count())
		out = run(self.admin_a, HEADER + "Fine Person,Student,,,,\nBroken,Wizard,,,,\n")
		self.assertFalse(out["done"])
		self.assertEqual(out["created"], [])
		self.assertEqual((users_count(), memberships_count()), before)

	def test_usernames_collide_politely_with_each_other_and_with_existing_ones(self):
		frappe.db.set_value("User", make_user("ri.someone@codelab.test", []), "username", "st_dina")
		out = run(self.admin_a, HEADER + "Dina Hassan,Student,,,,\nDina Hamdan,Student,,,,\nDina Haddad,Student,,,,\n")
		self.assertEqual([c["username"] for c in out["created"]], ["st_dina.dh", "st_dina.dh2", "st_dina.dh3"])

	def test_the_same_name_in_another_institute_is_a_new_person_not_a_merge(self):
		first = run(self.admin_a, HEADER + "Rania Shared,Student,,,,\n")
		second = run(self.admin_b, HEADER + "Rania Shared,Student,,,,\n")
		self.assertEqual(first["created"][0]["username"], "st_rania")
		self.assertEqual(second["created"][0]["username"], "st_rania.rs")
		self.assertNotEqual(first["created"][0]["user"], second["created"][0]["user"])
		self.assertFalse(inst.has_membership_in(first["created"][0]["user"], self.B, inst.STUDENT))

	def test_an_email_or_an_existing_username_adds_a_membership_and_never_a_second_account(self):
		person = make_person("ri.shared@codelab.test", self.B, inst.STUDENT)
		frappe.db.set_value("User", person, "username", "ri_shared")
		accounts = users_count()
		out = run(self.admin_a, HEADER + f"Shared Person,Student,,{person},,Import 6A\n")
		self.assertEqual(out["created"], [])
		self.assertEqual(users_count(), accounts)
		self.assertTrue(inst.has_membership_in(person, self.A, inst.STUDENT))
		self.assertTrue(inst.has_membership_in(person, self.B, inst.STUDENT))  # still at B
		self.assertIn(person, inst.class_roster([self.class_a])[self.class_a])
		# by an explicit existing username, as a second role
		out = run(self.admin_a, HEADER + "Shared Person,Teacher,,,ri_shared,\n")
		self.assertEqual(out["created"], [])
		self.assertTrue(inst.has_membership_in(person, self.A, inst.TEACHER))
		with self.assertRaises(Exception):
			check_password(person, "anything")  # their password was never touched or set by the import

	def test_an_explicit_username_that_belongs_to_someone_else_is_an_error_not_a_merge(self):
		other = make_person("ri.other@codelab.test", self.B, inst.STUDENT)
		frappe.db.set_value("User", other, "username", "st_taken")
		before = users_count()
		out = run(self.admin_a, HEADER + "Different Person,Student,st_taken,,,\n")
		self.assertFalse(out["done"])
		self.assertIn("already taken", "\n".join(out["problems"]))
		self.assertEqual(users_count(), before)
		self.assertFalse(inst.has_membership_in(other, self.A, inst.STUDENT))
		unknown = preview(self.admin_a, HEADER + "Nobody,Student,,,no_such_user,\n")
		self.assertIn("There is no account no_such_user", "\n".join(unknown["problems"]))

	def test_an_email_account_with_a_different_name_is_used_but_flagged(self):
		person = make_person("ri.named@codelab.test", self.B, inst.STUDENT)
		out = preview(self.admin_a, HEADER + f"Another Name,Student,,{person},,\n")
		self.assertEqual(out["rows"][0]["action"], "add_membership")
		self.assertTrue(out["rows"][0]["messages"])

	def test_arabic_names_are_kept_and_get_numbered_usernames(self):
		out = run(self.admin_a, HEADER + "عائشة الأحمد,Student,,,,\nمحمد علي,Student,,,,\nTeacher Arabic,Student,,,,\n")
		names = {c["full_name"]: c["username"] for c in out["created"]}
		self.assertEqual(names["عائشة الأحمد"], "st_student")
		self.assertEqual(names["محمد علي"], "st_student2")
		self.assertEqual(frappe.db.get_value("User", out["created"][0]["user"], "full_name"), "عائشة الأحمد")

	def test_missing_classes_are_an_error_unless_the_admin_asks_for_them_to_be_made(self):
		csv = HEADER + "Lead New,Teacher,,,,Brand New Class\nPupil New,Student,,,,Brand New Class\n"
		self.assertFalse(preview(self.admin_a, csv)["can_import"])
		self.assertTrue(preview(self.admin_a, csv, create_classes=1)["can_import"])
		out = run(self.admin_a, csv, create_classes=1)
		self.assertTrue(out["done"])
		name = frappe.db.get_value("Lab Class", {"title": "Brand New Class", "institute": self.A}, "name")
		self.assertTrue(name)
		self.assertEqual(frappe.db.get_value("Lab Class", name, "teacher"), out["created"][0]["user"])
		self.assertEqual(inst.class_roster([name])[name], [out["created"][1]["user"]])
		# a class that no teacher row names cannot be made
		self.assertFalse(preview(self.admin_a, HEADER + "Lonely Pupil,Student,,,,Class Without Teacher\n", create_classes=1)["can_import"])

	def test_the_practice_option_marks_the_new_memberships(self):
		out = run(self.admin_a, HEADER + "Intern One,Student,,,,\n", practice=1)
		self.assertEqual(frappe.db.get_value("Lab Institute Membership", {"user": out["created"][0]["user"]}, "is_practice"), 1)

	def test_a_platform_admin_protected_account_cannot_be_changed_by_an_import(self):
		out = preview(self.admin_a, HEADER + "Hira,Teacher,,Administrator,,\n")
		self.assertTrue(any("platform administrator" in p or "valid email" in p for p in out["problems"]))

	def test_only_an_institute_admin_of_that_institute_may_import(self):
		csv = HEADER + "Nope Person,Student,,,,\n"
		for user in (self.teacher_a, self.student_a):
			with self.assertRaises(frappe.PermissionError):
				run(user, csv)
			with self.assertRaises(frappe.PermissionError):
				preview(user, csv)
		with self.assertRaises(frappe.DoesNotExistError):
			run(self.admin_a, csv, institute=self.B)
		out = run("Administrator", HEADER + "Platform Made,Student,,,,\n", institute=self.B)  # the platform admin may name any institute
		self.assertTrue(inst.has_membership_in(out["created"][0]["user"], self.B, inst.STUDENT))

	def test_an_empty_or_huge_file_is_refused(self):
		with self.assertRaises(frappe.ValidationError):
			run(self.admin_a, "   ")
		with self.assertRaises(frappe.ValidationError):
			run(self.admin_a, "x" * 1_100_000)

	def test_a_failure_in_the_middle_rolls_everything_back(self):
		from unittest import mock

		before = (users_count(), memberships_count())
		with mock.patch("codelab.roster_import.audit.log", side_effect=RuntimeError("boom")):
			with self.assertRaises(frappe.ValidationError):
				run(self.admin_a, HEADER + "Rollback One,Student,,,,\nRollback Two,Student,,,,\n")
		self.assertEqual((users_count(), memberships_count()), before)


class TestFirstSignIn(ImportCase):
	def test_a_new_account_can_do_nothing_but_change_its_password(self):
		out = run(self.admin_a, HEADER + "First Login,Student,,,,Import 6A\n")
		user, password = out["created"][0]["user"], out["created"][0]["temporary_password"]
		with as_user(user):
			session = api.get_session()
			self.assertTrue(session["must_change_password"])
			with self.assertRaises(frappe.PermissionError):
				api.get_home()
			with self.assertRaises(frappe.PermissionError):
				api.get_my_classes()
			with self.assertRaises(frappe.AuthenticationError):
				api.change_password("wrong-password", "A-new-long-password-1")
			with self.assertRaises(frappe.ValidationError):
				api.change_password(password, "short")
			with self.assertRaises(frappe.ValidationError):
				api.change_password(password, password)
			api.change_password(password, "A-new-long-password-1")
			self.assertFalse(api.get_session()["must_change_password"])
			api.get_home()  # now works
		self.assertEqual(check_password(user, "A-new-long-password-1"), user)
		with self.assertRaises(frappe.AuthenticationError):
			check_password(user, password)  # the temporary password is dead


class TestPendingPasswordCanGetItsToken(ImportCase):
	def test_the_csrf_token_call_is_open_to_a_person_who_must_change_the_password(self):
		out = run(self.admin_a, HEADER + "Token Person,Student,,,,\n")
		with as_user(out["created"][0]["user"]):
			self.assertTrue(api.get_session_info()["csrf_token"])  # without it the browser could not send the password change
