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


def seed_activity() -> dict:
	"""Attempts and progress for the five demo students, so the teacher pages (heatmap, results) have something to show.

	Run: bench --site <site> execute codelab.demo.seed_activity

	Deterministic. Skips a student/task that already has progress, so it is safe to run twice.
	"""
	from datetime import timedelta

	from frappe.utils import add_to_date, now_datetime

	# per student: {lesson: [(task index, attempts, passed, seconds), ...]}
	plan = {
		1: {"py-print-strings": [(0, 1, True, 40), (1, 1, True, 35), (2, 3, True, 180), (3, 1, True, 60)], "py-variables-input": [(0, 2, True, 90)]},
		2: {"py-print-strings": [(0, 1, True, 50), (1, 2, True, 80), (2, 6, False, 420)]},
		3: {"py-print-strings": [(0, 4, True, 200), (1, 1, True, 45)], "web-my-school": [(0, 1, True, 70)]},
		4: {"py-print-strings": [(0, 7, False, 500)]},
		5: {},
	}
	made = 0
	for i, lessons in plan.items():
		student = f"student{i}@{DOMAIN}"
		if not frappe.db.exists("User", student):
			continue
		for lesson, tasks in lessons.items():
			ids = frappe.get_all("Lab Task", filters={"parent": lesson, "parenttype": "Lab Lesson"}, pluck="task_id", order_by="sequence asc")
			for index, attempts, passed, seconds in tasks:
				if index >= len(ids) or frappe.db.exists("Lab Task Progress", {"student": student, "lesson": lesson, "task_id": ids[index]}):
					continue
				base = add_to_date(now_datetime(), days=-(6 - i), minutes=index * 7)
				first_pass = None
				for n in range(attempts):
					ok = passed and n == attempts - 1
					when = base + timedelta(minutes=n)
					frappe.get_doc(
						{
							"doctype": "Lab Task Attempt", "student": student, "lesson": lesson, "task_id": ids[index],
							"code": f"print('attempt {n + 1}')", "tests_passed": 2 if ok else 1, "tests_total": 2,
							"time_spent_seconds": seconds // attempts, "attempted_on": when,
						}
					).insert(ignore_permissions=True)
					if ok:
						first_pass = when
				frappe.get_doc(
					{
						"doctype": "Lab Task Progress", "student": student, "lesson": lesson, "task_id": ids[index], "attempts": attempts,
						"status": "Completed" if passed else "In progress", "first_passed_on": first_pass, "best_tests_passed": 2 if passed else 1,
						"time_spent_seconds": seconds, "hints_used": 1 if attempts > 2 else 0, "last_attempt_on": base + timedelta(minutes=attempts),
					}
				).insert(ignore_permissions=True)
				made += 1
	frappe.db.commit()
	return {"progress_rows_created": made}


CERT_COURSE = "certificate-demo"
CERT_LESSON = "certificate-demo-lesson"


def seed_certificates() -> dict:
	"""A small course with a final test, so certificates can be tried end to end (and by the browser test).

	Run: bench --site <site> execute codelab.demo.seed_certificates

	Needs `codelab.demo.seed` first (the demo class and accounts). Makes a course "Certificate Demo" with one lesson of two tasks and a
	four-question multiple-choice final test (marked on the spot, no marker needed), switches certificates on for it, and gives the demo class
	the first organisation. Safe to run twice: whatever exists is kept.
	"""
	import json
	from datetime import timedelta

	from frappe.utils import add_to_date, now_datetime

	from codelab.certificates.seed import ensure_organisations
	from codelab.courses import ensure_course

	ensure_organisations()
	class_name = frappe.db.get_value("Lab Class", {"title": CLASS_TITLE, "teacher": TEACHER_EMAIL})
	if not class_name:
		frappe.throw("Run codelab.demo.seed first: the demo class does not exist yet.")
	organisation = frappe.db.get_value("Lab Organisation", {"title": "TechEthica Islamic Tech Academy"})
	if not frappe.db.get_value("Lab Class", class_name, "issuing_organisation"):
		frappe.db.set_value("Lab Class", class_name, "issuing_organisation", organisation)

	ensure_course(
		{
			"slug": CERT_COURSE,
			"title": "Certificate Demo",
			"description": "A tiny course to try certificates.",
			"category": "Python",
			"icon": "code",
			"accent_color": "purple",
			"grade_band": "",
			"estimated_hours": 1,
			"sequence": 900,
		}
	)
	if not frappe.db.exists("Lab Track", "certificate-demo"):
		frappe.get_doc({"doctype": "Lab Track", "title": "Certificate Demo", "slug": "certificate-demo", "sequence": 900}).insert(ignore_permissions=True)
	if not frappe.db.exists("Lab Lesson", CERT_LESSON):
		tests = json.dumps([{"label": "Prints something", "sourceIncludes": "print("}])
		frappe.get_doc(
			{
				"doctype": "Lab Lesson", "lesson_id": CERT_LESSON, "track": "certificate-demo", "course": CERT_COURSE, "title": "Say hello", "grade": 7,
				"runtime": "python", "story": "Print a greeting.", "starter": "# your code\n", "is_published": 1,
				"tasks": [
					{"task_id": f"task{i}", "sequence": i, "instruction": f"Print something ({i})", "hints": "[]", "solution": "print('hi')", "tests": tests}
					for i in (1, 2)
				],
			}
		).insert(ignore_permissions=True)

	test = frappe.db.get_value("Lab Test", {"title": "Certificate Demo final test", "teacher": TEACHER_EMAIL})
	if not test:
		now = now_datetime()
		doc = frappe.get_doc(
			{
				"doctype": "Lab Test", "title": "Certificate Demo final test", "teacher": TEACHER_EMAIL, "course": CERT_COURSE,
				"start_datetime": add_to_date(now, minutes=-10), "end_datetime": now + timedelta(days=30), "duration_minutes": 30,
				"results_release": "Immediately after submit", "pass_percentage": 50, "is_published": 1,
				"classes": [{"lab_class": class_name}],
				"items": [
					{
						"item_type": "Multiple choice",
						"marks": 1,
						"question": f"Question {i}: what does print do?",
						"options": json.dumps(["Nothing", "Shows text", "Deletes files"]),
						"correct_option": 1,
						"explanation": "print shows text.",
					}
					for i in range(1, 5)
				],
			}
		).insert(ignore_permissions=True)
		test = doc.name
	frappe.db.set_value("Lab Course", CERT_COURSE, {"certificate_enabled": 1, "final_test": test, "certificate_pass_percentage": 50})
	return {"course": CERT_COURSE, "lesson": CERT_LESSON, "test": test, "class": class_name, "organisation": organisation}
