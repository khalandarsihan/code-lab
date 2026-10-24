"""Reads and checks the CSV of students for the bulk import. Plain Python, no Frappe: easy to test.

Columns (header names are not case sensitive; spaces and dashes count as underscores):

    email         required, one per student
    first_name    required, unless full_name is given
    last_name     optional
    full_name     optional alternative to first_name + last_name ("Asha Verma")

Extra columns are ignored. A file with any problem is refused as a whole, and every problem is listed
with its line number, so the file can be fixed and tried again.
"""

import csv
import io
import re

MAX_ROWS = 1000
EMAIL = re.compile(r"^[^@\s,;<>()]+@[^@\s,;<>()]+\.[^@\s,;<>()]+$")
HEADER_ALIASES = {"e_mail": "email", "email_address": "email", "firstname": "first_name", "lastname": "last_name", "name": "full_name"}


def _header(name: str) -> str:
	key = re.sub(r"[\s\-]+", "_", (name or "").strip().lower().lstrip("﻿"))
	return HEADER_ALIASES.get(key, key)


def _split_name(full_name: str) -> tuple[str, str]:
	parts = full_name.split()
	return (parts[0], " ".join(parts[1:])) if parts else ("", "")


def parse_students_csv(text: str) -> tuple[list[dict], list[str]]:
	"""(students, problems). Each student is {line, email, first_name, last_name}. `problems` empty = file is fine."""
	problems = []
	rows = list(csv.reader(io.StringIO(text.lstrip("﻿"))))
	rows = [r for r in rows if any(cell.strip() for cell in r)]
	if not rows:
		return [], ["The file is empty."]

	header = [_header(h) for h in rows[0]]
	if "email" not in header:
		return [], ['The first row must be a header with an "email" column (and "first_name", or "full_name").']
	if not ({"first_name", "full_name"} & set(header)):
		return [], ['The header needs a "first_name" column (or "full_name").']
	if len(rows) - 1 > MAX_ROWS:
		return [], [f"Too many rows: {len(rows) - 1} (the limit is {MAX_ROWS} per file)."]

	students, seen = [], {}
	for index, cells in enumerate(rows[1:], start=2):  # line 1 is the header
		record = {header[i]: cells[i].strip() for i in range(min(len(header), len(cells)))}
		email = record.get("email", "").lower()
		first, last = record.get("first_name", ""), record.get("last_name", "")
		if not first and record.get("full_name"):
			first, last = _split_name(record["full_name"])

		if not email:
			problems.append(f"Line {index}: the email is missing.")
			continue
		if not EMAIL.match(email):
			problems.append(f"Line {index}: {email!r} is not a valid email address.")
			continue
		if not first:
			problems.append(f"Line {index}: the first name is missing for {email}.")
		if email in seen:
			problems.append(f"Line {index}: {email} appears twice (first on line {seen[email]}).")
			continue
		seen[email] = index
		students.append({"line": index, "email": email, "first_name": first, "last_name": last})
	return students, problems
