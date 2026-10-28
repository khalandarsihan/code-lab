"""Reads the CSV for the bulk account import, and makes usernames. Plain Python, no Frappe: easy to test.

Columns (header names are not case sensitive; spaces and dashes count as underscores):

    full_name          required
    role               required: Student or Teacher
    username           optional: a login name. Empty = made up as st_<firstname> / te_<firstname>
    email              optional: a real address. Matches an existing account (a membership is added) or becomes the new account's address
    existing_username  optional: names an account that already exists; the import adds a membership to it and creates nothing
    class              optional: a class of the institute, by its title or its ID

Blank rows are skipped. Extra columns are ignored. Every problem is listed with its line number, so the file can be fixed and tried again.
"""

import csv
import io
import re
import unicodedata

MAX_ROWS = 500
ROLES = {"student": "Student", "teacher": "Teacher", "طالب": "Student", "معلم": "Teacher"}
PREFIX = {"Student": "st_", "Teacher": "te_"}
FALLBACK_BASE = {"Student": "student", "Teacher": "teacher"}
EMAIL = re.compile(r"^[^@\s,;<>()]+@[^@\s,;<>()]+\.[^@\s,;<>()]+$")
USERNAME = re.compile(r"^[a-z0-9][a-z0-9._-]{1,38}[a-z0-9]$")
HEADER_ALIASES = {
	"name": "full_name", "fullname": "full_name", "e_mail": "email", "email_address": "email", "user_name": "username",
	"existing": "existing_username", "existingusername": "existing_username", "class_name": "class", "classroom": "class",
}  # fmt: skip


def _header(name: str) -> str:
	key = re.sub(r"[\s\-]+", "_", (name or "").strip().lower().lstrip("﻿"))
	return HEADER_ALIASES.get(key, key)


def ascii_fold(text: str) -> str:
	"""Lower-case letters and digits only: "Zoë O'Neil" -> "zoeoneil". Letters that have no ASCII form (Arabic, ...) are dropped."""
	text = unicodedata.normalize("NFKD", text or "")
	return re.sub(r"[^a-z0-9]", "", "".join(c for c in text if not unicodedata.combining(c)).lower())


def first_name(full_name: str) -> str:
	parts = (full_name or "").split()
	return parts[0] if parts else ""


def initials(full_name: str) -> str:
	"""Initials of every word, folded to ASCII ("Asha Verma" -> "av"). Empty when the name has no ASCII letters."""
	return "".join(ascii_fold(p)[:1] for p in (full_name or "").split())


def normalise_name(full_name: str) -> str:
	"""A name for comparing two people: case, accents and extra spaces do not matter."""
	return " ".join(unicodedata.normalize("NFKC", full_name or "").casefold().split())


def make_username(full_name: str, role: str, taken) -> str:
	"""st_<firstname> / te_<firstname>; on a collision add .<initials>; if that is taken too (or there are no ASCII letters in the name),
	add a number. `taken(name) -> bool` says whether a username is already used anywhere (any institute) or earlier in the file."""
	base = PREFIX[role] + (ascii_fold(first_name(full_name)) or FALLBACK_BASE[role])
	base = base[:30]
	candidates = [base]
	if initials(full_name):
		candidates.append(f"{base}.{initials(full_name)}")
	for candidate in candidates:
		if not taken(candidate):
			return candidate
	stem = candidates[-1]
	n = 2
	while taken(f"{stem}{n}"):
		n += 1
	return f"{stem}{n}"


def parse_roster_csv(text: str) -> tuple[list[dict], list[str]]:
	"""(rows, problems). Each row is {line, full_name, role, username, email, existing_username, class}. `problems` empty = the file is fine."""
	problems: list[str] = []
	reader = csv.reader(io.StringIO((text or "").lstrip("﻿")))
	rows, numbers = [], []
	for cells in reader:
		if any(cell.strip() for cell in cells):  # blank rows are skipped, but the line numbers stay those of the file
			rows.append(cells)
			numbers.append(reader.line_num)
	if not rows:
		return [], ["The file is empty."]
	header = [_header(h) for h in rows[0]]
	if "full_name" not in header or "role" not in header:
		return [], ['The first row must be a header with the columns "full_name" and "role" (and, if you like, "username", "email", "existing_username", "class").']
	if len(rows) - 1 > MAX_ROWS:
		return [], [f"Too many rows: {len(rows) - 1} (the limit is {MAX_ROWS} per file)."]
	seen_users: dict[str, int] = {}
	seen_emails: dict[str, int] = {}
	people: list[dict] = []
	for index, cells in zip(numbers[1:], rows[1:]):
		record = {header[i]: cells[i].strip() for i in range(min(len(header), len(cells)))}
		full_name = " ".join(record.get("full_name", "").split())
		role = ROLES.get(record.get("role", "").strip().casefold())
		username = record.get("username", "").strip().lower()
		email = record.get("email", "").strip().lower()
		existing = record.get("existing_username", "").strip().lower()
		where = f"Line {index}"
		bad = False
		if not full_name:
			problems.append(f"{where}: the full name is missing.")
			bad = True
		if len(full_name) > 140:
			problems.append(f"{where}: the full name is too long.")
			bad = True
		if not role:
			problems.append(f"{where}: the role {record.get('role', '')!r} is not valid (use Student or Teacher).")
			bad = True
		if username and not USERNAME.match(username):
			problems.append(f"{where}: the username {username!r} is not valid (3 to 40 lower-case letters, digits, dots, dashes, underscores).")
			bad = True
		if email and not EMAIL.match(email):
			problems.append(f"{where}: {email!r} is not a valid email address.")
			bad = True
		if existing and email:
			problems.append(f"{where}: give either an email or an existing username, not both.")
			bad = True
		if existing and username:
			problems.append(f"{where}: an existing username cannot be combined with a new username.")
			bad = True
		for label, value, seen in (("username", username, seen_users), ("existing username", existing, seen_users), ("email", email, seen_emails)):
			if value and value in seen and not bad:
				problems.append(f"{where}: the {label} {value} already appears on line {seen[value]}.")
				bad = True
		if bad:
			continue
		for value, seen in ((username, seen_users), (existing, seen_users), (email, seen_emails)):
			if value:
				seen[value] = index
		people.append(
			{"line": index, "full_name": full_name, "role": role, "username": username, "email": email, "existing_username": existing, "class": record.get("class", "").strip()}
		)
	return people, problems
