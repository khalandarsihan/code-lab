"""The audit trail of institute, membership and roster changes: who, what, when. One line per change, written by the API that
made it. A line never holds a password or any secret (only names, roles and counts)."""

import frappe

MAX_DETAIL = 1000


def log(action: str, institute: str | None, subject_doctype: str | None = None, subject: str | None = None, detail: str | None = None) -> None:
	frappe.get_doc(
		{
			"doctype": "Lab Audit Log",
			"institute": institute,
			"actor": frappe.session.user,
			"action": action,
			"subject_doctype": subject_doctype,
			"subject": str(subject)[:140] if subject else None,
			"detail": (detail or "")[:MAX_DETAIL] or None,
			"at": frappe.utils.now_datetime(),
		}
	).insert(ignore_permissions=True)


def query_conditions(user=None) -> str:
	"""Frappe-layer rule: the platform admin reads all lines, an institute admin those of their active institute, nobody else any."""
	from codelab.institutes import INSTITUTE_ADMIN, active_institute, active_roles, is_platform_admin

	user = user or frappe.session.user
	if is_platform_admin(user):
		return ""
	institute = active_institute(user)
	if institute and INSTITUTE_ADMIN in active_roles(user):
		return f"`tabLab Audit Log`.institute = {frappe.db.escape(institute)}"
	return "1=0"


def has_permission(doc, ptype=None, user=None, debug=False):
	from codelab.institutes import INSTITUTE_ADMIN, active_institute, active_roles, is_platform_admin

	user = user or frappe.session.user
	if is_platform_admin(user):
		return None
	if ptype in (None, "read", "select", "report") and doc.get("institute") == active_institute(user) and INSTITUTE_ADMIN in active_roles(user):
		return None
	return False
