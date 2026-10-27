"""Certificates on the server: who is eligible, Draft creation and refresh, and the catch-up job.

Everything is worked out here from the database (progress rows, the final test's marked attempt); nothing is ever taken
from the browser. A Draft is made once per student and course (the database enforces it), updated while it is still a
Draft, and never touched again once it is Approved or Revoked: a changed result then needs an explicit reissue.
"""

import frappe
from frappe import _
from frappe.utils import getdate, now_datetime

from codelab.certificates import ids, rules

MIN_KEY_LENGTH = 16


class SigningKeyMissing(frappe.ValidationError):
	"""`codelab_certificate_key` is not set in the site config. HTTP 503."""

	http_status_code = 503


# ---------------------------------------------------------------------------
# settings and the signing key
# ---------------------------------------------------------------------------
def settings() -> frappe._dict:
	"""The Lab Certificate Settings as plain values, with the documented defaults for anything not saved yet."""
	doc = frappe.get_cached_doc("Lab Certificate Settings")
	return frappe._dict(
		verify_base_url=(doc.verify_base_url or "").strip().rstrip("/"),
		id_prefix=doc.id_prefix or "CL",
		distinction=doc.distinction_percentage if doc.distinction_percentage else rules.DEFAULT_DISTINCTION_PERCENTAGE,
		merit=doc.merit_percentage if doc.merit_percentage else rules.DEFAULT_MERIT_PERCENTAGE,
		email_subject=doc.email_subject or "Your certificate: {{ course }}",
		email_body=doc.email_body or "",
	)


def signing_key() -> str | None:
	"""The HMAC key for certificate IDs, from common_site_config.json or site_config.json. Never stored in the repo."""
	key = frappe.conf.get("codelab_certificate_key")
	return key if isinstance(key, str) and len(key) >= MIN_KEY_LENGTH else None


def require_signing_key() -> str:
	key = signing_key()
	if not key:
		raise SigningKeyMissing(
			_("The certificate signing key is not set. Add codelab_certificate_key (at least {0} characters) to the site config.").format(MIN_KEY_LENGTH)
		)
	return key


def verify_base_url() -> str:
	return settings().verify_base_url or frappe.utils.get_url().rstrip("/")


def verify_url(certificate_id: str) -> str:
	return f"{verify_base_url()}/verify/{certificate_id}"


def new_certificate_id(organisation: str | None = None) -> str:
	"""The next ID: "<prefix>-<year>-<6-digit sequence>-<4 check characters>". The sequence restarts every year."""
	from frappe.model.naming import getseries

	key = require_signing_key()
	prefix = (organisation and frappe.db.get_value("Lab Organisation", organisation, "id_prefix")) or settings().id_prefix
	year = now_datetime().year
	sequence = int(getseries(f"codelab-certificate-{year}-", ids.SEQUENCE_DIGITS))
	return ids.make_id(prefix, year, sequence, key)


# ---------------------------------------------------------------------------
# what a student has done
# ---------------------------------------------------------------------------
def course_task_total(course: str) -> int:
	"""Tasks in the course's published lessons (what "all tasks" is measured against)."""
	return int(
		frappe.db.sql(
			"""
			select count(*) from `tabLab Task` t
			inner join `tabLab Lesson` l on l.name = t.parent and t.parenttype = 'Lab Lesson'
			where l.course = %s and l.is_published = 1
			""",
			(course,),
		)[0][0]
	)


def tasks_passed(course: str, students: list[str]) -> dict:
	"""{student: (tasks passed, day of the last pass)} for tasks that still exist in published lessons of the course."""
	if not students:
		return {}
	rows = frappe.db.sql(
		"""
		select p.student, count(*), max(p.first_passed_on)
		from `tabLab Task Progress` p
		inner join `tabLab Task` t on t.parent = p.lesson and t.parenttype = 'Lab Lesson' and t.task_id = p.task_id
		inner join `tabLab Lesson` l on l.name = p.lesson and l.is_published = 1
		where p.status = 'Completed' and l.course = %s and p.student in %s
		group by p.student
		""",
		(course, list(students)),
	)
	return {student: (int(n), last) for student, n, last in rows}


def final_attempts(test: str, students: list[str]) -> dict:
	"""{student: attempt row}. The attempt's total is the final score: teacher overrides are already counted in it."""
	if not students:
		return {}
	rows = frappe.get_all(
		"Lab Test Attempt",
		filters={"test": test, "student": ["in", list(students)]},
		fields=["name", "student", "status", "total_score", "max_score", "marked_on", "submitted_at"],
	)
	return {r.student: r for r in rows}


def class_and_organisation(student: str, test: str | None) -> tuple[str | None, str | None]:
	"""(class, organisation): a class of the student that was given the final test (lowest id), else any class of theirs."""
	rows = frappe.db.sql(
		"""
		select c.name, c.issuing_organisation,
			exists(select 1 from `tabLab Test Class` tc where tc.parent = %s and tc.parenttype = 'Lab Test' and tc.lab_class = c.name) as has_test
		from `tabLab Class` c
		inner join `tabLab Class Student` cs on cs.parent = c.name and cs.parenttype = 'Lab Class'
		where cs.student = %s
		order by has_test desc, c.name asc
		""",
		(test or "", student),
		as_dict=True,
	)
	if not rows:
		return None, None
	return rows[0].name, rows[0].issuing_organisation


def grade_label(class_name: str | None) -> str:
	grade = class_name and frappe.db.get_value("Lab Class", class_name, "grade")
	return f"Grade {int(grade)}" if grade else ""


def evaluate(course: frappe._dict, student: str, *, passed=None, attempt=None, total_tasks=None) -> frappe._dict:
	"""Everything about one student's standing for one course: what is missing (empty = eligible) and the result."""
	cfg = settings()
	if total_tasks is None:
		total_tasks = course_task_total(course.name)
	if passed is None:
		passed = tasks_passed(course.name, [student]).get(student, (0, None))
	if attempt is None and course.final_test:
		attempt = final_attempts(course.final_test, [student]).get(student)
	class_name, organisation = class_and_organisation(student, course.final_test)
	obtained = attempt.total_score if attempt else 0
	total = attempt.max_score if attempt else 0
	pass_percentage = course.certificate_pass_percentage
	missing = rules.missing_conditions(
		certificate_enabled=bool(course.certificate_enabled),
		final_test=course.final_test,
		tasks_total=total_tasks,
		tasks_passed=passed[0],
		attempt_status=attempt.status if attempt else None,
		obtained=obtained,
		total=total,
		pass_percentage=rules.DEFAULT_PASS_PERCENTAGE if pass_percentage is None else pass_percentage,
		has_organisation=bool(organisation),
	)
	days = [getdate(d) for d in (passed[1], attempt and (attempt.marked_on or attempt.submitted_at)) if d]
	return frappe._dict(
		student=student,
		course=course.name,
		missing=missing,
		eligible=not missing,
		tasks_passed=passed[0],
		tasks_total=total_tasks,
		attempt=attempt.name if attempt else None,
		attempt_status=attempt.status if attempt else None,
		marks_obtained=obtained,
		marks_total=total,
		percentage=rules.percentage(obtained, total),
		band=rules.band_for(obtained, total, cfg.distinction, cfg.merit) if total else None,
		lab_class=class_name,
		organisation=organisation,
		completion_date=max(days) if days else getdate(now_datetime()),
	)


def course_row(course_name: str) -> frappe._dict | None:
	return frappe.db.get_value(
		"Lab Course",
		course_name,
		["name", "title", "category", "certificate_enabled", "final_test", "certificate_pass_percentage"],
		as_dict=True,
	)


# ---------------------------------------------------------------------------
# Drafts
# ---------------------------------------------------------------------------
def _result_values(ev: frappe._dict) -> dict:
	return {
		"final_test_attempt": ev.attempt,
		"marks_obtained": ev.marks_obtained,
		"marks_total": ev.marks_total,
		"percentage": ev.percentage,
		"band": ev.band,
		"completion_date": ev.completion_date,
	}


def sync_student_course(student: str, course_name: str) -> str | None:
	"""Make or refresh the Draft for an eligible student. Returns the certificate's name, or None when nothing was needed.

	* no certificate yet and eligible: a new Draft with a new ID;
	* a Draft exists: its result is refreshed (a better, or a lowered, score) while it is still a Draft;
	* Approved or Revoked: left exactly as it is (only an explicit reissue changes it);
	* not eligible: nothing is made.
	"""
	course = course_row(course_name)
	if not course or not course.certificate_enabled or not course.final_test:
		return None
	existing = frappe.db.get_value("Lab Certificate", {"student": student, "course": course_name}, ["name", "status"], as_dict=True)
	if existing and existing.status != rules.DRAFT:
		return None
	ev = evaluate(course, student)
	if not ev.eligible:
		return None
	if existing:
		frappe.db.set_value("Lab Certificate", existing.name, _result_values(ev), update_modified=True)
		return existing.name
	if not signing_key():
		return None  # no Draft can be made without an ID; the admin page says so and the catch-up job tries again
	frappe.db.savepoint("codelab_certificate_draft")
	try:
		doc = frappe.get_doc(
			{
				"doctype": "Lab Certificate",
				"student": student,
				"full_name": frappe.db.get_value("User", student, "full_name") or student,
				"course": course_name,
				"lab_class": ev.lab_class,
				"grade_label": grade_label(ev.lab_class),
				"organisation": ev.organisation,
				"certificate_id": new_certificate_id(ev.organisation),
				"revision": 1,
				"status": rules.DRAFT,
				**_result_values(ev),
			}
		).insert(ignore_permissions=True)
	except (frappe.DuplicateEntryError, frappe.UniqueValidationError):  # a parallel request made it first
		frappe.db.rollback(save_point="codelab_certificate_draft")
		return None
	return doc.name


def after_attempt_scored(attempt_name: str) -> None:
	"""Called after an attempt's total is recomputed (marking finished or a teacher overrode a score).

	A problem here must never break marking, so it is logged and swallowed."""
	try:
		attempt = frappe.db.get_value("Lab Test Attempt", attempt_name, ["student", "test", "status"], as_dict=True)
		if not attempt or attempt.status != rules.MARKED:
			return
		for course in frappe.get_all("Lab Course", filters={"final_test": attempt.test, "certificate_enabled": 1}, pluck="name"):
			frappe.db.savepoint("codelab_certificate_hook")
			try:
				sync_student_course(attempt.student, course)
			except Exception:
				frappe.db.rollback(save_point="codelab_certificate_hook")
				raise
	except Exception:
		frappe.log_error(title="Code Lab: certificate draft could not be updated")


def catch_up() -> int:
	"""Hourly: Drafts for everyone who is eligible and has none, and fresh results on Drafts. Returns how many Drafts were made."""
	made = 0
	for course in frappe.get_all("Lab Course", filters={"certificate_enabled": 1, "final_test": ["is", "set"]}, pluck="name"):
		have = set(frappe.get_all("Lab Certificate", filters={"course": course}, pluck="student"))
		students = frappe.db.sql_list(
			"select distinct student from `tabLab Test Attempt` where status = 'Marked' "
			"and test = (select final_test from `tabLab Course` where name = %s)",
			(course,),
		)
		for student in students:
			try:
				if sync_student_course(student, course) and student not in have:
					made += 1
			except Exception:
				frappe.log_error(title="Code Lab: certificate catch-up failed for one student")
	return made
