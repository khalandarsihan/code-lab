"""Who may do what in Code Lab. System Manager is the admin; there is no separate admin role."""

import frappe

from codelab.install import CERTIFICATE_MANAGER_ROLE, STUDENT_ROLE, TEACHER_ROLE

ADMIN_ROLE = "System Manager"


def _user(user=None):
	return user or frappe.session.user


def is_admin(user=None):
	user = _user(user)
	return user == "Administrator" or ADMIN_ROLE in frappe.get_roles(user)


def is_teacher(user=None):
	return TEACHER_ROLE in frappe.get_roles(_user(user))


def is_student(user=None):
	return STUDENT_ROLE in frappe.get_roles(_user(user))


def is_certificate_manager(user=None):
	"""May approve, revoke and reissue certificates: a Certificate Manager, or an admin (System Manager)."""
	user = _user(user)
	return is_admin(user) or CERTIFICATE_MANAGER_ROLE in frappe.get_roles(user)


def has_codelab_access(user=None):
	"""True for admins, teachers, students and certificate managers. Anyone else (and Guest) may not use Code Lab."""
	user = _user(user)
	if user == "Guest":
		return False
	roles = set(frappe.get_roles(user))
	return bool(roles & {ADMIN_ROLE, TEACHER_ROLE, STUDENT_ROLE, CERTIFICATE_MANAGER_ROLE}) or user == "Administrator"


# ---------------------------------------------------------------------------
# Row-level rules (wired up in hooks.py)
#
#   Student      reads only their own Attempts and Progress rows.
#   Teacher      also reads rows of students in classes where they are the teacher.
#   System Mgr   reads everything.
#
# Nobody but the API (which uses ignore_permissions) creates or edits Attempts/Progress as a
# student or teacher: the DocType permissions give those roles read access only.
# ---------------------------------------------------------------------------

STUDENT_DATA_DOCTYPES = ("Lab Task Attempt", "Lab Task Progress", "Lab Badge Award")


def student_ids_taught_by(teacher: str) -> list[str]:
	"""Users listed as students in any class where `teacher` is the teacher."""
	return frappe.db.sql_list(
		"""
		select distinct cs.student
		from `tabLab Class Student` cs
		inner join `tabLab Class` c on c.name = cs.parent and cs.parenttype = 'Lab Class'
		where c.teacher = %s
		""",
		teacher,
	)


def student_data_query_conditions(user=None, doctype=None):
	"""Extra SQL for get_list/REST on Attempt and Progress: which rows this user may see."""
	user = _user(user)
	if is_admin(user):
		return ""

	table = f"`tab{doctype or 'Lab Task Attempt'}`"
	roles = set(frappe.get_roles(user))
	quoted = frappe.db.escape(user)
	conditions = []
	if STUDENT_ROLE in roles or TEACHER_ROLE in roles:
		conditions.append(f"{table}.student = {quoted}")
	if TEACHER_ROLE in roles:
		conditions.append(
			f"{table}.student in (select cs.student from `tabLab Class Student` cs "
			"inner join `tabLab Class` c on c.name = cs.parent and cs.parenttype = 'Lab Class' "
			f"where c.teacher = {quoted})"
		)
	if not conditions:
		return "1=0"
	return "(" + " or ".join(conditions) + ")"


def has_student_data_permission(doc, ptype=None, user=None, debug=False):
	"""Controller check for single Attempt/Progress documents. It can only deny (see frappe.permissions)."""
	user = _user(user)
	if is_admin(user):
		return None
	student = doc.get("student")
	if student == user:
		return None
	if is_teacher(user) and ptype in (None, "read", "select", "report", "export", "print") and student in student_ids_taught_by(user):
		return None
	return False


def class_query_conditions(user=None):
	user = _user(user)
	if is_admin(user):
		return ""
	if is_teacher(user):
		return f"`tabLab Class`.teacher = {frappe.db.escape(user)}"
	return "1=0"


def has_class_permission(doc, ptype=None, user=None, debug=False):
	user = _user(user)
	if is_admin(user):
		return None
	if is_teacher(user) and doc.get("teacher") == user:
		return None
	return False


# ---------------------------------------------------------------------------
# Tests and test attempts: teachers reach their own tests and the attempts at them; students reach
# neither through the DocType layer (the API hands them only their own, filtered data); admins all.
# ---------------------------------------------------------------------------
def test_query_conditions(user=None):
	user = _user(user)
	if is_admin(user):
		return ""
	if is_teacher(user):
		return f"`tabLab Test`.teacher = {frappe.db.escape(user)}"
	return "1=0"


def has_test_permission(doc, ptype=None, user=None, debug=False):
	user = _user(user)
	if is_admin(user):
		return None
	if is_teacher(user) and doc.get("teacher") == user and ptype in (None, "read", "select", "report", "export", "print"):
		return None
	return False


def test_attempt_query_conditions(user=None):
	user = _user(user)
	if is_admin(user):
		return ""
	if is_teacher(user):
		return f"`tabLab Test Attempt`.test in (select t.name from `tabLab Test` t where t.teacher = {frappe.db.escape(user)})"
	return "1=0"


def has_test_attempt_permission(doc, ptype=None, user=None, debug=False):
	user = _user(user)
	if is_admin(user):
		return None
	if (
		is_teacher(user)
		and ptype in (None, "read", "select", "report", "export", "print")
		and frappe.db.get_value("Lab Test", doc.get("test"), "teacher") == user
	):
		return None
	return False


# ---------------------------------------------------------------------------
# Certificates: managers and admins reach all of them; a teacher reads (never edits) the certificates of their own
# classes, Drafts included; a student has no access through the DocType layer (the API hands them their own
# Approved certificates only).
# ---------------------------------------------------------------------------
def certificate_query_conditions(user=None):
	user = _user(user)
	if is_certificate_manager(user):
		return ""
	if is_teacher(user):
		return (
			"`tabLab Certificate`.lab_class in "
			f"(select c.name from `tabLab Class` c where c.teacher = {frappe.db.escape(user)})"
		)
	return "1=0"


def has_certificate_permission(doc, ptype=None, user=None, debug=False):
	user = _user(user)
	if is_certificate_manager(user):
		return None
	if (
		is_teacher(user)
		and ptype in (None, "read", "select", "report", "export", "print")
		and doc.get("lab_class")
		and frappe.db.get_value("Lab Class", doc.get("lab_class"), "teacher") == user
	):
		return None
	return False
