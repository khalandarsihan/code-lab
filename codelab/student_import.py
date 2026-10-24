"""Bulk-create students from a CSV and put them in a class. Admin only (a bench command).

    bench --site <site> codelab-import-students students.csv --class "Demo Class 7A" --dry-run
    bench --site <site> codelab-import-students students.csv --class CLASS-00001
    bench --site <site> codelab-import-students students.csv --create-class "Class 6B" --teacher t@school.org --grade 6

New accounts are Website Users with the Code Lab Student role (no desk). Either each one gets a random
password, written to a file that is NOT part of the repository (default ./codelab-passwords-<time>.csv, created
with owner-only permissions and never overwritten), or, with --send-reset-emails, Frappe's standard
password-reset email is sent to each new student (the site needs outgoing email set up).
Passwords are never printed. An existing student account is reused (its password is not touched); an existing account that
belongs to a teacher, an admin or anyone with other roles is a problem and stops the import. Nothing is written when
anything is wrong, and --dry-run shows what would happen without writing anything.
"""

import csv
import os
import secrets
from datetime import datetime

import frappe
from frappe import _
from frappe.utils import getdate, nowdate
from frappe.utils.password import update_password

from codelab.install import STUDENT_ROLE, TEACHER_ROLE
from codelab.student_csv import parse_students_csv

SAVEPOINT = "codelab_import_students"
GENERIC_ROLES = {"All", "Guest", "Desk User"}


def default_passwords_path() -> str:
	return os.path.abspath(f"codelab-passwords-{datetime.now():%Y%m%d-%H%M%S}.csv")


def _find_class(name_or_title: str) -> str:
	if frappe.db.exists("Lab Class", name_or_title):
		return name_or_title
	matches = frappe.get_all("Lab Class", filters={"title": name_or_title}, pluck="name")
	if len(matches) == 1:
		return matches[0]
	if not matches:
		frappe.throw(_("There is no class {0}. Use its ID (CLASS-00001) or exact title, or --create-class.").format(name_or_title))
	frappe.throw(_("{0} classes are called {1}. Use the class ID instead: {2}").format(len(matches), name_or_title, ", ".join(matches)))


def _classify(student: dict) -> tuple[str, str | None]:
	"""('new', None) | ('existing', None) | ('blocked', reason)."""
	email = student["email"]
	if not frappe.db.exists("User", email):
		return "new", None
	roles = set(frappe.get_all("Has Role", filters={"parent": email, "parenttype": "User"}, pluck="role")) - GENERIC_ROLES
	if STUDENT_ROLE in roles and not roles - {STUDENT_ROLE}:
		return "existing", None
	other = ", ".join(sorted(roles - {STUDENT_ROLE})) or "no Code Lab role"
	return "blocked", _("{0} already has an account with {1}; it was not changed.").format(email, other)


def import_students(
	csv_text: str,
	class_name: str | None = None,
	create_class: dict | None = None,
	dry_run: bool = False,
	send_reset_emails: bool = False,
	passwords_file: str | None = None,
) -> dict:
	"""Returns {problems, created, existing, added_to_class, class, passwords_file, dry_run}. Raises nothing for bad data:
	problems come back in `problems` and nothing is written."""
	students, problems = parse_students_csv(csv_text)
	result = {
		"problems": problems, "created": [], "existing": [], "added_to_class": [], "already_in_class": [],
		"class": None, "passwords_file": None, "dry_run": dry_run,
	}  # fmt: skip

	if bool(class_name) == bool(create_class):
		problems.append(_("Give exactly one of --class (an existing class) or --create-class (a new one)."))
	if send_reset_emails and passwords_file:
		problems.append(_("Choose either --send-reset-emails or --passwords-file, not both."))
	if create_class:
		teacher = create_class.get("teacher")
		if not teacher or not frappe.db.exists("User", teacher) or TEACHER_ROLE not in frappe.get_roles(teacher):
			problems.append(_("--teacher must be an existing user with the Code Lab Teacher role."))
		if not create_class.get("title"):
			problems.append(_("--create-class needs a title."))
	existing_class = None
	if class_name:
		try:
			existing_class = _find_class(class_name)
		except frappe.ValidationError as e:
			problems.append(str(e))
	if send_reset_emails and not dry_run and not frappe.db.get_value("Email Account", {"enable_outgoing": 1, "default_outgoing": 1}):
		problems.append(_("--send-reset-emails needs a default outgoing email account on this site. Use a passwords file instead."))

	kinds = {}
	for s in students:
		kind, reason = _classify(s)
		kinds[s["email"]] = kind
		if reason:
			problems.append(f"Line {s['line']}: {reason}")
	if problems:
		return result

	already = set()
	if existing_class:
		already = set(frappe.get_all("Lab Class Student", filters={"parent": existing_class, "parenttype": "Lab Class"}, pluck="student"))
	result["class"] = existing_class or create_class["title"]
	for s in students:
		(result["created"] if kinds[s["email"]] == "new" else result["existing"]).append(s["email"])
		(result["already_in_class"] if s["email"] in already else result["added_to_class"]).append(s["email"])
	if dry_run:
		return result

	path = None
	passwords = {}
	frappe.db.savepoint(SAVEPOINT)
	try:
		for s in students:
			if kinds[s["email"]] != "new":
				continue
			user = frappe.get_doc(
				{
					"doctype": "User",
					"email": s["email"],
					"first_name": s["first_name"],
					"last_name": s["last_name"],
					"send_welcome_email": 0,
					"enabled": 1,
					"user_type": "Website User",
					"roles": [{"role": STUDENT_ROLE}],
				}
			).insert(ignore_permissions=True)
			if send_reset_emails:
				user.reset_password(send_email=True)
			else:
				passwords[s["email"]] = secrets.token_urlsafe(9)
				update_password(s["email"], passwords[s["email"]])

		if create_class:
			year = create_class.get("academic_year") or f"{getdate(nowdate()).year}-{str(getdate(nowdate()).year + 1)[2:]}"
			cls = frappe.get_doc(
				{
					"doctype": "Lab Class",
					"title": create_class["title"],
					"grade": create_class.get("grade") or 0,
					"academic_year": year,
					"teacher": create_class["teacher"],
					"students": [{"student": s["email"]} for s in students],
				}
			).insert(ignore_permissions=True)
			result["class"] = cls.name
		else:
			cls = frappe.get_doc("Lab Class", existing_class)
			for email in result["added_to_class"]:
				cls.append("students", {"student": email})
			if result["added_to_class"]:
				cls.save(ignore_permissions=True)

		if passwords:
			# Written before the commit: if the file cannot be made, nothing is created.
			path = passwords_file or default_passwords_path()
			_write_passwords(path, students, passwords)
			result["passwords_file"] = path
	except Exception:
		frappe.db.rollback(save_point=SAVEPOINT)
		if path and os.path.exists(path):
			os.remove(path)
		raise
	return result


def _write_passwords(path: str, students: list[dict], passwords: dict) -> None:
	"""Owner-only, and never over an existing file."""
	fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
	with os.fdopen(fd, "w", newline="", encoding="utf-8") as f:
		out = csv.writer(f)
		out.writerow(["email", "first_name", "last_name", "password"])
		for s in students:
			if s["email"] in passwords:
				out.writerow([s["email"], s["first_name"], s["last_name"], passwords[s["email"]]])
