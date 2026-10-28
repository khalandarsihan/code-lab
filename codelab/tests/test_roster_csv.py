"""The CSV reader and the username maker for the roster import. Pure Python: no Frappe site needed."""

import unittest

from codelab.roster_csv import MAX_ROWS, ascii_fold, initials, make_username, normalise_name, parse_roster_csv

HEADER = "full_name,role,username,email,existing_username,class\n"


class TestParse(unittest.TestCase):
	def test_a_normal_file_with_blank_rows_and_extra_columns(self):
		text = "﻿Full Name,Role,Class,Notes\nAsha Verma,Student,6A,hello\n\n ,, ,\nMr Khan,teacher,6A,\n"
		rows, problems = parse_roster_csv(text)
		self.assertEqual(problems, [])
		self.assertEqual([(r["line"], r["full_name"], r["role"], r["class"]) for r in rows], [(2, "Asha Verma", "Student", "6A"), (5, "Mr Khan", "Teacher", "6A")])

	def test_header_aliases_and_case(self):
		rows, problems = parse_roster_csv("Name,ROLE,User-Name,E-mail\nAsha,Student,st_asha,Asha@Example.com\n")
		self.assertEqual(problems, [])
		self.assertEqual((rows[0]["username"], rows[0]["email"]), ("st_asha", "asha@example.com"))

	def test_arabic_names_and_arabic_role_words(self):
		rows, problems = parse_roster_csv(HEADER + "عائشة الأحمد,طالب,,,,الصف السادس\nمحمد علي,معلم,,,,\n")
		self.assertEqual(problems, [])
		self.assertEqual([(r["full_name"], r["role"], r["class"]) for r in rows], [("عائشة الأحمد", "Student", "الصف السادس"), ("محمد علي", "Teacher", "")])

	def test_invalid_roles_usernames_and_emails_are_listed_with_their_line(self):
		text = HEADER + "A B,admin,,,,\nC D,Student,Bad Name,,,\nE F,Student,,not-an-email,,\n,Student,,,,\nG H,Student,,,,\n"
		rows, problems = parse_roster_csv(text)
		self.assertEqual([r["full_name"] for r in rows], ["G H"])
		joined = "\n".join(problems)
		for fragment in ("Line 2", "role 'admin'", "Line 3", "username", "Line 4", "not a valid email", "Line 5", "full name is missing"):
			self.assertIn(fragment, joined)

	def test_duplicates_inside_the_file_are_reported_and_the_second_row_dropped(self):
		text = HEADER + "A B,Student,st_ab,a@x.test,,\nC D,Student,st_ab,,,\nE F,Teacher,,a@x.test,,\nG H,Student,,,st_zz,\nI J,Student,,,st_zz,\n"
		rows, problems = parse_roster_csv(text)
		self.assertEqual([r["full_name"] for r in rows], ["A B", "G H"])
		self.assertEqual(len(problems), 3)
		self.assertIn("already appears on line 2", problems[0])

	def test_an_email_and_an_existing_username_on_one_row_is_refused(self):
		_rows, problems = parse_roster_csv(HEADER + "A B,Student,,a@x.test,st_ab,\nC D,Student,st_cd,,st_zz,\n")
		self.assertEqual(len(problems), 2)

	def test_an_empty_file_a_missing_header_and_too_many_rows(self):
		self.assertEqual(parse_roster_csv("")[1], ["The file is empty."])
		self.assertIn("header", parse_roster_csv("name,class\nA,B\n")[1][0])
		big = "full_name,role\n" + "A B,Student\n" * (MAX_ROWS + 1)
		self.assertIn("Too many rows", parse_roster_csv(big)[1][0])


class TestUsernames(unittest.TestCase):
	def taken_from(self, *names):
		return lambda n: n in names

	def test_prefix_and_first_name(self):
		self.assertEqual(make_username("Asha Verma", "Student", lambda n: False), "st_asha")
		self.assertEqual(make_username("Khalid Al-Sayed", "Teacher", lambda n: False), "te_khalid")

	def test_a_collision_adds_the_initials_then_a_number(self):
		self.assertEqual(make_username("Asha Verma", "Student", self.taken_from("st_asha")), "st_asha.av")
		self.assertEqual(make_username("Asha Verma", "Student", self.taken_from("st_asha", "st_asha.av")), "st_asha.av2")
		self.assertEqual(make_username("Asha Verma", "Student", self.taken_from("st_asha", "st_asha.av", "st_asha.av2")), "st_asha.av3")

	def test_accents_are_folded_and_punctuation_dropped(self):
		self.assertEqual(ascii_fold("Zoë O'Neil"), "zoeoneil")
		self.assertEqual(make_username("Zoë Ångström", "Student", lambda n: False), "st_zoe")
		self.assertEqual(initials("Zoë Ångström"), "za")

	def test_arabic_names_get_a_numbered_fallback_because_they_have_no_ascii_letters(self):
		taken = set()

		def is_taken(n):
			return n in taken

		names = []
		for full in ("عائشة الأحمد", "محمد علي", "فاطمة"):
			name = make_username(full, "Student", is_taken)
			taken.add(name)
			names.append(name)
		self.assertEqual(names, ["st_student", "st_student2", "st_student3"])

	def test_names_are_compared_without_case_accent_or_spacing_differences(self):
		self.assertEqual(normalise_name("  Asha   VERMA "), normalise_name("asha verma"))
		self.assertEqual(normalise_name("عائشة  الأحمد"), normalise_name("عائشة الأحمد"))
		self.assertNotEqual(normalise_name("Asha Verma"), normalise_name("Asha Varma"))


if __name__ == "__main__":
	unittest.main()
