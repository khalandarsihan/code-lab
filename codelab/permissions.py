"""Who may do what in Code Lab.

Two levels:

* **Platform admin**: Frappe `System Manager` (or Administrator). Sees every institute. There is no separate Code Lab admin role.
* **Everyone else** acts through an *active membership* in an *active institute* (see codelab/institutes.py). What they reach is
  decided by their roles in the institute they are working in right now (the active institute):

      Institute Admin       everything of that institute (classes, students, tests, attempts, certificates), nothing of any other
      Teacher               the classes where they are lead teacher or co-teacher, and those classes' students, attempts, marks, tests
                            and certificates, in that institute only
      Student               their own data, in that institute
      Certificate Manager   the certificates of that institute

  Ending a membership, ending its dates, or suspending the institute removes access at once: every check reads the memberships.

The row-level rules for Frappe's own layer (`get_list`, REST, reports) are wired up in hooks.py; the whitelisted API modules use the same
helpers. Nobody but the API (which uses ignore_permissions) creates or edits attempts and progress: the DocType permissions give those
roles read access only.
"""

import frappe

from codelab import institutes as inst
from codelab.institutes import (
	CERTIFICATE_MANAGER,
	INSTITUTE_ADMIN,
	STUDENT,
	TEACHER,
	active_institute,
	active_roles,
	class_scope_where,
	is_platform_admin,
)

ADMIN_ROLE = "System Manager"
READ_TYPES = (None, "read", "select", "report", "export", "print")


def _user(user=None):
	return user or frappe.session.user


def is_admin(user=None):
	"""The platform admin."""
	return is_platform_admin(_user(user))


def is_institute_admin(user=None):
	"""Institute Admin in the institute the user is working in. (The platform admin is above this, see is_admin.)"""
	return INSTITUTE_ADMIN in active_roles(_user(user))


def is_teacher(user=None):
	"""Teacher in the institute the user is working in."""
	return TEACHER in active_roles(_user(user))


def is_student(user=None):
	return STUDENT in active_roles(_user(user))


def is_certificate_manager(user=None):
	"""May approve, revoke and reissue certificates: the platform admin, or a Certificate Manager or Institute Admin of the active institute."""
	user = _user(user)
	return is_admin(user) or bool(active_roles(user) & {CERTIFICATE_MANAGER, INSTITUTE_ADMIN})


def has_codelab_access(user=None):
	"""True for the platform admin and for anyone with an active membership in an active institute. Everyone else (and Guest) may not use Code Lab."""
	user = _user(user)
	if user == "Guest":
		return False
	return is_admin(user) or bool(inst.active_memberships(user))


def in_staff_view(user=None):
	"""May use the teacher area: the platform admin, or a Teacher or Institute Admin of the active institute."""
	user = _user(user)
	return is_admin(user) or bool(active_roles(user) & {TEACHER, INSTITUTE_ADMIN})


# ---------------------------------------------------------------------------
# Student data (attempts, progress, badges)
#
#   Student        own rows (attempts: of the active institute)
#   Teacher        rows of the active students of their classes (attempts: of the active institute)
#   Institute Adm  every row of the active institute
#   Platform admin everything
#
# Progress and badges describe the person's learning and are one row per person, not per institute, so a teacher or institute admin
# reaches them through the class roster or the institute's student memberships, not through the institute label on the row.
# ---------------------------------------------------------------------------
STUDENT_DATA_DOCTYPES = ("Lab Task Attempt", "Lab Task Progress", "Lab Badge Award")
PERSON_DOCTYPES = ("Lab Task Progress", "Lab Badge Award")


def student_ids_taught_by(teacher: str) -> list[str]:
	"""The active students of the classes the user may reach in their active institute (a teacher's classes, or all of an institute admin's)."""
	return inst.student_ids_in_scope(teacher)


def institute_student_ids(institute: str) -> list[str]:
	"""Everyone who has (or had) a Student membership in the institute."""
	return frappe.db.sql_list(
		"select distinct user from `tabLab Institute Membership` where institute = %s and role_in_institute = 'Student'", (institute,)
	)


def roster_subquery(user: str) -> str:
	"""SQL: the students (active roster members) of the classes the user may reach in the active institute."""
	return (
		"select cs.student from `tabLab Class Student` cs "
		"inner join `tabLab Class` c on c.name = cs.parent and cs.parenttype = 'Lab Class' "
		"inner join `tabLab Institute Membership` m on m.user = cs.student and m.institute = c.institute "
		f"and m.role_in_institute = 'Student' and {inst.active_membership_sql('m')} "
		f"where {class_scope_where(user, 'c')}"
	)


def student_data_query_conditions(user=None, doctype=None):
	"""Extra SQL for get_list/REST on Attempt, Progress and Badge rows: which rows this user may see."""
	user = _user(user)
	if is_admin(user):
		return ""
	doctype = doctype or "Lab Task Attempt"
	table = f"`tab{doctype}`"
	institute = active_institute(user)
	roles = active_roles(user)
	if not institute or not roles:
		return "1=0"
	quote = frappe.db.escape
	person = doctype in PERSON_DOCTYPES
	here = f"{table}.institute = {quote(institute)}"
	own = f"{table}.student = {quote(user)}"
	conditions = [own if person else f"({own} and {here})"]
	if INSTITUTE_ADMIN in roles:
		if person:
			conditions.append(
				f"{table}.student in (select m.user from `tabLab Institute Membership` m where m.institute = {quote(institute)} "
				"and m.role_in_institute = 'Student')"
			)
		else:
			conditions.append(here)
	elif TEACHER in roles:
		scoped = f"{table}.student in ({roster_subquery(user)})"
		conditions.append(scoped if person else f"({scoped} and {here})")
	return "(" + " or ".join(conditions) + ")"


def has_student_data_permission(doc, ptype=None, user=None, debug=False):
	"""Controller check for single Attempt/Progress/Badge documents. It can only deny (see frappe.permissions)."""
	user = _user(user)
	if is_admin(user):
		return None
	institute = active_institute(user)
	roles = active_roles(user)
	if not institute or not roles:
		return False
	person = doc.doctype in PERSON_DOCTYPES
	if not person and doc.get("institute") and doc.get("institute") != institute:
		return False
	student = doc.get("student")
	if student == user:
		return None
	if ptype not in READ_TYPES:
		return False
	if INSTITUTE_ADMIN in roles:
		if not person or student in institute_student_ids(institute):
			return None
		return False
	if TEACHER in roles and student in student_ids_taught_by(user):
		return None
	return False


# ---------------------------------------------------------------------------
# Classes
# ---------------------------------------------------------------------------
def class_query_conditions(user=None):
	user = _user(user)
	if is_admin(user):
		return ""
	return class_scope_where(user, "`tabLab Class`")


def has_class_permission(doc, ptype=None, user=None, debug=False):
	user = _user(user)
	if is_admin(user):
		return None
	if INSTITUTE_ADMIN in active_roles(user) and doc.get("institute") in (None, active_institute(user)):
		if doc.is_new() or inst.can_access_class(user, doc.name):
			return None
		return False
	if ptype in READ_TYPES and not doc.is_new() and inst.can_access_class(user, doc.name):
		return None
	return False


# ---------------------------------------------------------------------------
# Tests and test attempts: a teacher reaches the tests they own (and the attempts at them), an institute admin every test of the
# institute, both only in the active institute; students reach neither through the DocType layer (the API hands them only their own,
# filtered data); the platform admin all.
# ---------------------------------------------------------------------------
def test_scope_where(user: str, alias: str) -> str:
	"""SQL on a Lab Test row (`alias`): the tests this user may reach in the active institute."""
	if is_admin(user):
		return "1=1"
	institute = active_institute(user)
	roles = active_roles(user)
	quote = frappe.db.escape
	here = f"{alias}.institute = {quote(institute)}" if institute else "1=0"
	if INSTITUTE_ADMIN in roles:
		return here
	if TEACHER in roles:
		return f"({here} and {alias}.teacher = {quote(user)})"
	return "1=0"


def test_query_conditions(user=None):
	user = _user(user)
	if is_admin(user):
		return ""
	return test_scope_where(user, "`tabLab Test`")


def can_access_test(user: str, test_name) -> bool:
	if not test_name:
		return False
	return bool(frappe.db.sql(f"select 1 from `tabLab Test` t where t.name = %s and {test_scope_where(user, 't')}", (test_name,)))


def has_test_permission(doc, ptype=None, user=None, debug=False):
	user = _user(user)
	if is_admin(user):
		return None
	if ptype in READ_TYPES and not doc.is_new() and can_access_test(user, doc.name):
		return None
	return False


def test_attempt_query_conditions(user=None):
	user = _user(user)
	if is_admin(user):
		return ""
	return f"`tabLab Test Attempt`.test in (select t.name from `tabLab Test` t where {test_scope_where(user, 't')})"


def has_test_attempt_permission(doc, ptype=None, user=None, debug=False):
	user = _user(user)
	if is_admin(user):
		return None
	if ptype in READ_TYPES and can_access_test(user, doc.get("test")):
		return None
	return False


# ---------------------------------------------------------------------------
# Certificates: the platform admin reaches all of them; a Certificate Manager or Institute Admin those of the active institute; a teacher
# reads (never edits) the certificates of their own classes in the active institute, Drafts included; a student has no access
# through the DocType layer (the API hands them their own Approved certificates only).
# ---------------------------------------------------------------------------
def certificate_query_conditions(user=None):
	user = _user(user)
	if is_admin(user):
		return ""
	institute = active_institute(user)
	roles = active_roles(user)
	if not institute:
		return "1=0"
	quote = frappe.db.escape
	here = f"`tabLab Certificate`.institute = {quote(institute)}"
	if roles & {CERTIFICATE_MANAGER, INSTITUTE_ADMIN}:
		return here
	if TEACHER in roles:
		return f"({here} and `tabLab Certificate`.lab_class in (select c.name from `tabLab Class` c where {class_scope_where(user, 'c')}))"
	return "1=0"


def has_certificate_permission(doc, ptype=None, user=None, debug=False):
	user = _user(user)
	if is_admin(user):
		return None
	institute = active_institute(user)
	roles = active_roles(user)
	if not institute or doc.get("institute") != institute:
		return False
	if roles & {CERTIFICATE_MANAGER, INSTITUTE_ADMIN}:
		return None
	if TEACHER in roles and ptype in READ_TYPES and doc.get("lab_class") and inst.can_access_class(user, doc.get("lab_class")):
		return None
	return False


# ---------------------------------------------------------------------------
# Institutes and memberships: the platform admin reaches all; an institute admin their own institute and its memberships (and may add or
# change memberships there, never elsewhere); everyone else only reads their own memberships.
# ---------------------------------------------------------------------------
def institute_query_conditions(user=None):
	user = _user(user)
	if is_admin(user):
		return ""
	institute = active_institute(user)
	if institute and INSTITUTE_ADMIN in active_roles(user):
		return f"`tabLab Institute`.name = {frappe.db.escape(institute)}"
	return "1=0"


def has_institute_permission(doc, ptype=None, user=None, debug=False):
	user = _user(user)
	if is_admin(user):
		return None
	if ptype in READ_TYPES and doc.name == active_institute(user) and INSTITUTE_ADMIN in active_roles(user):
		return None
	return False


def membership_query_conditions(user=None):
	user = _user(user)
	if is_admin(user):
		return ""
	institute = active_institute(user)
	if institute and INSTITUTE_ADMIN in active_roles(user):
		return f"`tabLab Institute Membership`.institute = {frappe.db.escape(institute)}"
	return "1=0"


def has_membership_permission(doc, ptype=None, user=None, debug=False):
	user = _user(user)
	if is_admin(user):
		return None
	if INSTITUTE_ADMIN in active_roles(user) and doc.get("institute") == active_institute(user):
		return None
	return False
