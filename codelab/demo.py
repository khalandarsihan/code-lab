"""Demo data: one teacher, one class, five students and the lessons.

    bench --site <site> execute codelab.demo.seed

Safe to run twice. Passwords are random, are printed once when an account is created and are
never stored anywhere else. To get new passwords for the existing demo accounts:

    bench --site <site> execute codelab.demo.seed --kwargs "{'reset_passwords': True}"

All addresses use the reserved `.test` domain, so no email can ever be delivered to them.
"""

import secrets

import frappe
from frappe.utils import getdate, nowdate
from frappe.utils.password import update_password

from codelab.importer import import_lessons
from codelab.install import STUDENT_ROLE, TEACHER_ROLE, ensure_roles

DOMAIN = "codelab.test"
TEACHER_EMAIL = f"teacher@{DOMAIN}"
STUDENT_EMAILS = [f"student{i}@{DOMAIN}" for i in range(1, 6)]
CLASS_TITLE = "Demo Class 7A"


def seed(reset_passwords: bool = False) -> dict:
	ensure_roles()

	created = []
	passwords = {}

	def account(email, first_name, last_name, role):
		is_new = not frappe.db.exists("User", email)
		if is_new:
			frappe.get_doc(
				{
					"doctype": "User",
					"email": email,
					"first_name": first_name,
					"last_name": last_name,
					"send_welcome_email": 0,
					"enabled": 1,
					# Website User: no access to the desk (/app). Frappe also works this out from the roles.
					"user_type": "Website User",
					"roles": [{"role": role}],
				}
			).insert(ignore_permissions=True)
			created.append(email)
		else:
			user = frappe.get_doc("User", email)
			if role not in {r.role for r in user.roles}:
				user.append("roles", {"role": role})
			user.enabled = 1
			user.save(ignore_permissions=True)
		if is_new or reset_passwords:
			passwords[email] = secrets.token_urlsafe(12)
			update_password(email, passwords[email])

	account(TEACHER_EMAIL, "Demo", "Teacher", TEACHER_ROLE)
	for i, email in enumerate(STUDENT_EMAILS, start=1):
		account(email, "Demo", f"Student {i}", STUDENT_ROLE)

	class_name = frappe.db.get_value("Lab Class", {"title": CLASS_TITLE, "teacher": TEACHER_EMAIL})
	if class_name:
		cls = frappe.get_doc("Lab Class", class_name)
		have = {r.student for r in cls.students}
		missing = [e for e in STUDENT_EMAILS if e not in have]
		for email in missing:
			cls.append("students", {"student": email})
		if missing:
			cls.save(ignore_permissions=True)
	else:
		year = getdate(nowdate()).year
		cls = frappe.get_doc(
			{
				"doctype": "Lab Class",
				"title": CLASS_TITLE,
				"grade": 7,
				"academic_year": f"{year}-{str(year + 1)[2:]}",
				"teacher": TEACHER_EMAIL,
				"students": [{"student": e} for e in STUDENT_EMAILS],
			}
		).insert(ignore_permissions=True)
		created.append(f"class {cls.name}")

	lessons = import_lessons()

	if passwords:
		print("\nDemo accounts (these passwords are shown once and are not stored anywhere):")
		for email, password in passwords.items():
			print(f"  {email:<28} {password}")
		print()
	else:
		print("Demo accounts already exist; passwords unchanged. Use reset_passwords=True to set new ones.")
	print(
		f"Lessons: {len(lessons['created'])} created, {len(lessons['updated'])} updated, "
		f"{len(lessons['unchanged'])} unchanged."
	)
	return {"created": created, "class": cls.name, "lessons": {k: len(v) for k, v in lessons.items()}}
