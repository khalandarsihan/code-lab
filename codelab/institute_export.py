"""Export of one institute's data (JSON, or a ZIP of CSV files). Re-exported from codelab.api.

Only an Institute Admin of the institute, or the platform admin, may ask. It contains that institute's rows and nothing of any other
institute, and never a password, a password hash, a key or an image file. Every export is written to the audit log. What is in it, and
how a departing customer's data is handed back and then removed, is in docs/institute-data-export-and-deletion.md.
"""

import csv
import io
import json
import zipfile

import frappe
from frappe import _

from codelab import audit
from codelab.assess.rules import csv_safe
from codelab.exceptions import InvalidAttempt
from codelab.institute_api import _require_institute_admin

FORMATS = ("json", "csv")
PARTS = ("institute", "memberships", "classes", "tests", "test_attempts", "task_attempts", "task_progress", "certificates", "audit_log")


def _rows(doctype: str, filters: dict, fields: list[str], order_by: str = "creation asc") -> list[dict]:
	return [dict(r) for r in frappe.get_all(doctype, filters=filters, fields=fields, order_by=order_by, limit_page_length=0)]


def collect(institute: str) -> dict:
	"""All the parts of the export, as plain lists of dicts."""
	doc = frappe.get_doc("Lab Institute", institute)
	branding = {}
	if doc.certificate_organisation:
		branding = frappe.db.get_value(
			"Lab Organisation", doc.certificate_organisation,
			["short_name", "tagline_line_1", "tagline_line_2", "accent_primary", "accent_secondary", "footer_text", "signatory_name", "signatory_title", "id_prefix"],
			as_dict=True,
		) or {}  # fmt: skip
	students = frappe.db.sql_list(
		"select distinct user from `tabLab Institute Membership` where institute = %s and role_in_institute = 'Student'", (institute,)
	)
	memberships = frappe.db.sql(
		"""
		select m.user as email, u.username, u.full_name, m.role_in_institute as role, m.status, m.start_date, m.end_date, m.is_practice, m.note
		from `tabLab Institute Membership` m inner join `tabUser` u on u.name = m.user
		where m.institute = %s order by u.full_name, m.role_in_institute
		""",
		(institute,),
		as_dict=True,
	)
	classes = []
	for c in frappe.get_all(
		"Lab Class", filters={"institute": institute}, fields=["name", "title", "grade", "academic_year", "status", "is_practice", "teacher"], order_by="name asc"
	):
		classes.append(
			{
				**c,
				"co_teachers": frappe.get_all("Lab Class Teacher", filters={"parent": c.name}, pluck="teacher", order_by="idx"),
				"students": frappe.get_all("Lab Class Student", filters={"parent": c.name}, pluck="student", order_by="idx"),
			}
		)
	tests = []
	for t in frappe.get_all(
		"Lab Test", filters={"institute": institute},
		fields=["name", "title", "teacher", "course", "status", "start_datetime", "end_datetime", "duration_minutes", "pass_percentage", "total_marks", "results_release"],
		order_by="creation asc",
	):  # fmt: skip
		tests.append(
			{
				**t,
				"classes": frappe.get_all("Lab Test Class", filters={"parent": t.name}, pluck="lab_class"),
				"items": frappe.get_all(
					"Lab Test Item", filters={"parent": t.name},
					fields=["sequence", "item_type", "marks", "lesson", "task_id", "question", "options", "correct_option"], order_by="sequence asc",
				),
			}
		)  # fmt: skip
	return {
		"institute": [
			{
				"code": doc.name, "title": doc.title, "status": doc.status, "address": doc.address, "contact_name": doc.contact_name,
				"contact_email": doc.contact_email, "contact_phone": doc.contact_phone, "plan": doc.plan, "max_students": doc.max_students,
				"max_teachers": doc.max_teachers, **{f"branding_{k}": v for k, v in dict(branding).items()},
			}
		],  # fmt: skip
		"memberships": [dict(m) for m in memberships],
		"classes": classes,
		"tests": tests,
		"test_attempts": _rows(
			"Lab Test Attempt", {"institute": institute},
			["name", "student", "test", "status", "started_at", "submitted_at", "total_score", "max_score", "percentage", "released", "teacher_comment"],
		),  # fmt: skip
		"task_attempts": _rows(
			"Lab Task Attempt", {"institute": institute},
			["name", "student", "lesson", "task_id", "passed", "tests_passed", "tests_total", "hints_used", "time_spent_seconds", "attempted_on", "code"],
		),  # fmt: skip
		"task_progress": _rows(
			"Lab Task Progress", {"student": ["in", students or [""]]},
			["student", "lesson", "task_id", "status", "attempts", "best_tests_passed", "first_passed_on", "hints_used", "time_spent_seconds", "last_attempt_on", "stars"],
		),  # fmt: skip
		"certificates": _rows(
			"Lab Certificate", {"institute": institute},
			["certificate_id", "status", "student", "full_name", "course", "lab_class", "marks_obtained", "marks_total", "percentage", "band", "completion_date", "approved_on", "revoked_on"],
		),  # fmt: skip
		"audit_log": _rows("Lab Audit Log", {"institute": institute}, ["actor", "action", "subject_doctype", "subject", "detail", "at"], order_by="at asc"),
	}


def _cell(value) -> str:
	if isinstance(value, (list, tuple)):
		value = "; ".join(str(v) if not isinstance(v, dict) else json.dumps(v, ensure_ascii=False, default=str) for v in value)
	return csv_safe(value)


def to_csv_zip(parts: dict) -> bytes:
	buffer = io.BytesIO()
	with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
		for name, rows in parts.items():
			out = io.StringIO()
			out.write("﻿")  # so a spreadsheet reads Arabic names as UTF-8
			if rows:
				columns = list(rows[0].keys())
				writer = csv.writer(out)
				writer.writerow(columns)
				for row in rows:
					writer.writerow([_cell(row.get(c)) for c in columns])
			archive.writestr(zipfile.ZipInfo(f"{name}.csv", date_time=(2026, 1, 1, 0, 0, 0)), out.getvalue())
	return buffer.getvalue()


@frappe.whitelist(allow_guest=True)
def export_institute_data(format="json", institute=None):
	"""Download one institute's data: `format=json` (one file) or `format=csv` (a ZIP with one CSV per part). An institute admin gets
	their own institute; the platform admin names any with `institute`. Written to the audit log."""
	_user, institute = _require_institute_admin(institute)
	if format not in FORMATS:
		raise InvalidAttempt(_("The format must be json or csv."))
	parts = collect(institute)
	audit.log("data exported", institute, "Lab Institute", institute, format)
	today = frappe.utils.nowdate()
	if format == "json":
		document = {"exported_on": today, "institute": parts["institute"][0], **{k: v for k, v in parts.items() if k != "institute"}}
		content = json.dumps(document, ensure_ascii=False, indent=1, default=str).encode()
		name, mime = f"{institute}-{today}.json", "application/json"
	else:
		content, name, mime = to_csv_zip(parts), f"{institute}-{today}.zip", "application/zip"
	frappe.local.response.filename = name
	frappe.local.response.filecontent = content
	frappe.local.response.type = "download"
	frappe.local.response.content_type = mime
	frappe.local.response.display_content_as = "attachment"
	return None

