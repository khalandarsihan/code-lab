"""The student CSV reader (codelab/student_csv.py). Plain unit tests: no database needed."""

import unittest

from codelab.student_csv import MAX_ROWS, parse_students_csv


class TestParseStudentsCsv(unittest.TestCase):
	def test_reads_students(self):
		students, problems = parse_students_csv("email,first_name,last_name\nasha@school.org,Asha,Verma\nRavi@School.org,Ravi,\n")
		self.assertEqual(problems, [])
		self.assertEqual(
			students,
			[
				{"line": 2, "email": "asha@school.org", "first_name": "Asha", "last_name": "Verma"},
				{"line": 3, "email": "ravi@school.org", "first_name": "Ravi", "last_name": ""},  # emails are lower-cased
			],
		)

	def test_header_names_are_forgiving_and_extra_columns_ignored(self):
		students, problems = parse_students_csv("﻿E-mail, First Name ,LAST-NAME,Roll No\nasha@school.org,Asha,Verma,12\n")
		self.assertEqual((problems, students[0]["first_name"], students[0]["last_name"]), ([], "Asha", "Verma"))

	def test_full_name_can_replace_first_and_last(self):
		students, problems = parse_students_csv("email,name\nasha@school.org,Asha Devi Verma\nravi@school.org,Ravi\n")
		self.assertEqual(problems, [])
		self.assertEqual((students[0]["first_name"], students[0]["last_name"]), ("Asha", "Devi Verma"))
		self.assertEqual((students[1]["first_name"], students[1]["last_name"]), ("Ravi", ""))

	def test_blank_lines_and_quotes(self):
		students, problems = parse_students_csv('email,first_name,last_name\n\nasha@school.org,"Asha","Verma, Jr"\n\n')
		self.assertEqual((problems, students[0]["last_name"]), ([], "Verma, Jr"))

	def test_every_problem_is_listed_with_its_line(self):
		text = "email,first_name\nasha@school.org,Asha\nnot-an-email,Ravi\n,Meena\nasha@school.org,Again\nkabir@school.org,\n"
		students, problems = parse_students_csv(text)
		self.assertEqual(len(problems), 4)
		self.assertIn("Line 3", problems[0])
		self.assertIn("Line 4: the email is missing", problems[1])
		self.assertIn("Line 5: asha@school.org appears twice (first on line 2)", problems[2])
		self.assertIn("Line 6: the first name is missing", problems[3])
		self.assertEqual([s["email"] for s in students], ["asha@school.org", "kabir@school.org"])

	def test_a_bad_header_is_refused(self):
		for text in ("first_name\nAsha\n", "email\nasha@school.org\n", "", "\n\n"):
			students, problems = parse_students_csv(text)
			self.assertEqual((students, len(problems)), ([], 1), text)

	def test_too_many_rows(self):
		text = "email,first_name\n" + "".join(f"s{i}@school.org,S\n" for i in range(MAX_ROWS + 1))
		self.assertIn("Too many rows", parse_students_csv(text)[1][0])

	def test_odd_addresses_are_refused(self):
		for bad in ("a b@school.org", "a@b", "a@@b.org", "<a>@b.org", "a@b.org;c@d.org"):
			self.assertEqual(len(parse_students_csv(f"email,first_name\n{bad},A\n")[1]), 1, bad)


if __name__ == "__main__":
	unittest.main()
