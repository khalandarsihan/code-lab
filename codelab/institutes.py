"""Institutes (tenants), memberships and the active institute: the one place that decides who belongs where.

The model, in short:

* A **Lab Institute** is a customer (a school, an academy). Courses and lessons are shared by all of them; people, classes, tests,
  attempts and certificates belong to exactly one.
* A **Lab Institute Membership** says a user is an Institute Admin, Teacher, Student or Certificate Manager in one institute, for a
  while. A user may have many (also different roles in different institutes). Access exists only while a membership is *active*:
  status Active, today inside its start and end dates, and the institute itself Active (not suspended).
* The **active institute** is the institute the user works in right now. It is stored on the server (a user default), validated on
  every read against the active memberships, and changed only by `set_active_institute`. A user with one membership never has to choose.
* The platform admin (Frappe `System Manager`, or Administrator) sees every institute and needs no membership.

Everything here is plain functions over the database, so the permission code in codelab.permissions, the API modules and the Frappe
hooks all ask the same questions. Roles (`Code Lab Teacher`, ...) are kept in step with memberships for the coarse Frappe checks, but
the narrowing is always done with memberships.
"""

import re

import frappe
from frappe import _
from frappe.utils import nowdate

from codelab.install import CERTIFICATE_MANAGER_ROLE, INSTITUTE_ADMIN_ROLE, STUDENT_ROLE, TEACHER_ROLE

INSTITUTE_ADMIN = "Institute Admin"
TEACHER = "Teacher"
STUDENT = "Student"
CERTIFICATE_MANAGER = "Certificate Manager"
MEMBERSHIP_ROLES = (INSTITUTE_ADMIN, TEACHER, STUDENT, CERTIFICATE_MANAGER)
ROLE_FOR = {
	INSTITUTE_ADMIN: INSTITUTE_ADMIN_ROLE,
	TEACHER: TEACHER_ROLE,
	STUDENT: STUDENT_ROLE,
	CERTIFICATE_MANAGER: CERTIFICATE_MANAGER_ROLE,
}
CODE_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9-]{1,19}$")
DEFAULT_TITLE = "Hira Computing Systems"
LEGACY_DEFAULT_TITLE = "Default Institute"  # what the first version of the migration called it
DEFAULT_CODE = "DEFAULT"
CONTEXT_KEY = "codelab_institute"

ACTIVE = "Active"
ENDED = "Ended"
SUSPENDED = "Suspended"


# ---------------------------------------------------------------------------
# who is a platform admin
# ---------------------------------------------------------------------------
def _user(user=None) -> str:
	return user or frappe.session.user


def is_platform_admin(user=None) -> bool:
	"""Administrator or a System Manager. Sees every institute, belongs to none."""
	user = _user(user)
	return user == "Administrator" or "System Manager" in frappe.get_roles(user)


# ---------------------------------------------------------------------------
# the default institute (what existing data was attached to)
# ---------------------------------------------------------------------------
def default_institute() -> str | None:
	"""The institute marked as default (the one that received the data from before institutes), else the oldest one."""
	name = frappe.db.get_value("Lab Institute", {"is_default": 1}, "name")
	return name or frappe.db.get_value("Lab Institute", {}, "name", order_by="creation asc")


def ensure_default_institute() -> str:
	"""Create "Default Institute" when there is no institute at all. Never renames or changes an existing one."""
	existing = default_institute()
	if existing:
		return existing
	doc = frappe.get_doc(
		{"doctype": "Lab Institute", "title": DEFAULT_TITLE, "code": DEFAULT_CODE, "status": ACTIVE, "is_default": 1}
	)
	doc.insert(ignore_permissions=True)
	return doc.name


# ---------------------------------------------------------------------------
# memberships
# ---------------------------------------------------------------------------
def active_membership_sql(alias: str = "m") -> str:
	"""SQL for "this membership is active today". The institute's own status is checked separately (see below)."""
	today = frappe.db.escape(nowdate())
	return (
		f"({alias}.status = 'Active' and ({alias}.start_date is null or {alias}.start_date <= {today}) "
		f"and ({alias}.end_date is null or {alias}.end_date >= {today}))"
	)


def active_memberships(user=None) -> list[frappe._dict]:
	"""The user's active memberships in active institutes: name, institute, institute_title, role, is_practice."""
	user = _user(user)
	if user == "Guest":
		return []
	return frappe.db.sql(
		f"""
		select m.name, m.institute, i.title as institute_title, m.role_in_institute as role, m.is_practice
		from `tabLab Institute Membership` m
		inner join `tabLab Institute` i on i.name = m.institute
		where m.user = %s and i.status = 'Active' and {active_membership_sql("m")}
		order by i.title asc, m.creation asc
		""",
		(user,),
		as_dict=True,
	)


def membership_roles(user, institute) -> set[str]:
	"""The roles the user holds right now in one institute (membership roles, such as "Teacher")."""
	if not institute:
		return set()
	return {m.role for m in active_memberships(user) if m.institute == institute}


def has_active_membership(user=None, role: str | None = None, institute: str | None = None) -> bool:
	return any(
		(role is None or m.role == role) and (institute is None or m.institute == institute) for m in active_memberships(user)
	)


def has_any_membership(user) -> bool:
	"""Any membership at all, whatever its status. A user with none is a legacy account (see sync_legacy_user)."""
	return bool(frappe.db.exists("Lab Institute Membership", {"user": user}))


def has_membership_in(user: str, institute: str, role: str) -> bool:
	return role in membership_roles(user, institute)


# ---------------------------------------------------------------------------
# the active institute (server-side context)
# ---------------------------------------------------------------------------
def stored_institute(user: str) -> str | None:
	try:
		return frappe.db.get_value("DefaultValue", {"parent": user, "defkey": CONTEXT_KEY, "parenttype": "__default"}, "defvalue")
	except Exception:
		return None


def active_institute(user=None) -> str | None:
	"""The institute this user works in now, or None.

	A person with memberships gets the stored choice if it is still an active membership, else the first one (alphabetically by
	institute name). The platform admin gets the stored choice if it names a real institute (it narrows only the screens, never the
	permissions), else None, which means "all institutes".
	"""
	user = _user(user)
	if user == "Guest":
		return None
	stored = stored_institute(user)
	if is_platform_admin(user):
		return stored if stored and frappe.db.exists("Lab Institute", stored) else None
	memberships = active_memberships(user)
	if not memberships:
		return None
	institutes = []
	for m in memberships:
		if m.institute not in institutes:
			institutes.append(m.institute)
	return stored if stored in institutes else institutes[0]


def active_roles(user=None) -> set[str]:
	"""Membership roles in the active institute."""
	user = _user(user)
	return membership_roles(user, active_institute(user))


def set_active_institute(institute: str, user=None) -> str:
	"""Switch the user's active institute. Refused unless they hold an active membership there (a platform admin may pick any)."""
	user = _user(user)
	if not institute or not frappe.db.exists("Lab Institute", institute):
		frappe.throw(_("That institute was not found."), frappe.DoesNotExistError)
	if not is_platform_admin(user) and not has_active_membership(user, institute=institute):
		frappe.throw(_("That institute was not found."), frappe.DoesNotExistError)
	frappe.defaults.set_user_default(CONTEXT_KEY, institute, user=user)
	return institute


def clear_active_institute(user=None) -> None:
	user = _user(user)
	frappe.defaults.clear_user_default(CONTEXT_KEY, user=user)


def memberships_summary(user=None) -> list[dict]:
	"""For the switcher: one row per institute with the roles held there, and which one is active."""
	user = _user(user)
	current = active_institute(user)
	rows: dict[str, dict] = {}
	for m in active_memberships(user):
		row = rows.setdefault(m.institute, {"institute": m.institute, "title": m.institute_title, "roles": [], "active": m.institute == current})
		row["roles"].append(m.role)
	return list(rows.values())


# ---------------------------------------------------------------------------
# what a user may reach in the active institute
# ---------------------------------------------------------------------------
def is_institute_admin(user=None) -> bool:
	"""Institute Admin in the active institute (the platform admin is not one: they are above it)."""
	return INSTITUTE_ADMIN in active_roles(user)


def is_teacher_here(user=None) -> bool:
	return TEACHER in active_roles(user)


def is_student_here(user=None) -> bool:
	return STUDENT in active_roles(user)


def is_certificate_manager_here(user=None) -> bool:
	roles = active_roles(user)
	return bool(roles & {CERTIFICATE_MANAGER, INSTITUTE_ADMIN})


def course_limit(user=None) -> set[str] | None:
	"""The courses this person may open, or None for "every course".

	Only a person who is *just a student* in their active institute is limited, and only when their Student membership lists courses
	(an empty list means every course). Teachers, administrators, certificate managers and the platform admin are never limited, and
	neither is someone with no membership (a legacy account)."""
	user = _user(user)
	if user in ("Guest", "Administrator") or is_platform_admin(user):
		return None
	institute = active_institute(user)
	mine = [m for m in active_memberships(user) if m.institute == institute]
	if not mine or any(m.role != STUDENT for m in mine):
		return None
	names = [m.name for m in mine]
	courses = frappe.get_all("Lab Membership Course", filters={"parent": ["in", names], "parenttype": "Lab Institute Membership"}, pluck="course")
	return set(courses) if courses else None


def can_open_course(course: str | None, user=None) -> bool:
	limit = course_limit(user)
	return limit is None or course in limit


def class_scope_where(user=None, alias: str = "c", certificates: bool = False) -> str:
	"""A SQL condition on `alias` (a Lab Class row): the classes the user may reach in the active institute.

	Platform admin: all. Institute Admin: every class of the institute. Teacher: the classes of the institute where they are the lead
	teacher or listed as a co-teacher. Anyone else: none. Archived classes are included (they are history, not hidden data).
	"""
	user = _user(user)
	if is_platform_admin(user):
		return "1=1"
	institute = active_institute(user)
	if not institute:
		return "1=0"
	roles = membership_roles(user, institute)
	quote = frappe.db.escape
	here = f"{alias}.institute = {quote(institute)}"
	if INSTITUTE_ADMIN in roles or (certificates and CERTIFICATE_MANAGER in roles):
		return here  # (a Certificate Manager reaches every class of the institute for the certificate pages only, never for marks or attempts)
	if TEACHER in roles:
		return (
			f"({here} and ({alias}.teacher = {quote(user)} or exists (select 1 from `tabLab Class Teacher` ct "
			f"where ct.parent = {alias}.name and ct.parenttype = 'Lab Class' and ct.teacher = {quote(user)})))"
		)
	return "1=0"


def teaches_class(user: str, class_name: str) -> bool:
	"""True when the user is the lead teacher or a listed co-teacher of the class AND holds an active Teacher membership in the class's
	institute. Independent of the active institute (used when a record is written, such as a test for several classes)."""
	row = frappe.db.get_value("Lab Class", class_name, ["institute", "teacher"], as_dict=True) if class_name else None
	if not row or not has_membership_in(user, row.institute, TEACHER):
		return False
	return row.teacher == user or bool(frappe.db.exists("Lab Class Teacher", {"parent": class_name, "parenttype": "Lab Class", "teacher": user}))


def reaches_class(user: str, class_name: str) -> bool:
	"""teaches_class, or Institute Admin of the class's institute. Independent of the active institute."""
	if teaches_class(user, class_name):
		return True
	institute = institute_for_class(class_name)
	return bool(institute) and has_membership_in(user, institute, INSTITUTE_ADMIN)


def class_names(user=None, include_archived: bool = True, certificates: bool = False) -> list[str]:
	"""Names of the classes the user may reach (see class_scope_where)."""
	extra = "" if include_archived else " and c.status = 'Active'"
	return frappe.db.sql_list(f"select c.name from `tabLab Class` c where {class_scope_where(user, 'c', certificates)}{extra} order by c.name")


def can_access_class(user, class_name, certificates: bool = False) -> bool:
	"""True when the class is one the user may reach. A class of another institute (or another teacher) is simply "no"."""
	if not class_name:
		return False
	return bool(frappe.db.sql(f"select 1 from `tabLab Class` c where c.name = %s and {class_scope_where(user, 'c', certificates)}", (class_name,)))


def class_roster(names: list[str], active_only: bool = True, real_only: bool = False) -> dict[str, list[str]]:
	"""{class: [student users]} in roster order, each once. With active_only (the default) a student whose Student membership in the
	class's institute is not active any more is left out: their data stays, but nobody sees them in a live roster.
	With real_only, practice accounts (interns) are left out as well: the numbers that describe a class or an institute never count them."""
	members: dict[str, list[str]] = {n: [] for n in names}
	if not names:
		return members
	join = ""
	if active_only or real_only:
		join = (
			"inner join `tabLab Institute Membership` m on m.user = cs.student and m.institute = c.institute "
			f"and m.role_in_institute = 'Student' and {active_membership_sql('m') if active_only else '1=1'}"
			f"{' and m.is_practice = 0' if real_only else ''}"
		)
	rows = frappe.db.sql(
		f"""
		select cs.parent, cs.student
		from `tabLab Class Student` cs
		inner join `tabLab Class` c on c.name = cs.parent
		{join}
		where cs.parenttype = 'Lab Class' and cs.parent in %s
		order by cs.idx
		""",
		(list(names),),
	)
	for parent, student in rows:
		if student not in members[parent]:
			members[parent].append(student)
	return members


def student_class_names(student: str, institute: str | None = None) -> list[str]:
	"""The classes (any status) the student is on the roster of, in one institute: the given one, else the student's active institute."""
	institute = institute or active_institute(student)
	if not institute:
		return []
	return frappe.db.sql_list(
		"""
		select distinct cs.parent from `tabLab Class Student` cs
		inner join `tabLab Class` c on c.name = cs.parent
		where cs.parenttype = 'Lab Class' and cs.student = %s and c.institute = %s
		""",
		(student, institute),
	)


def student_ids_in_scope(user=None) -> list[str]:
	"""Students whose data the user may read as a teacher or institute admin in the active institute (active roster members)."""
	user = _user(user)
	if is_platform_admin(user):
		return frappe.db.sql_list("select distinct student from `tabLab Class Student` where parenttype = 'Lab Class'")
	roster = class_roster(class_names(user))
	students = {s for members in roster.values() for s in members}
	institute = active_institute(user)
	if institute and is_institute_admin(user):  # an institute admin reaches every active student of the institute, class or not
		students |= set(institute_students(institute))
	return sorted(students)


def institute_students(institute: str) -> list[str]:
	"""Users with an active Student membership in the institute (practice accounts included)."""
	return frappe.db.sql_list(
		f"select distinct m.user from `tabLab Institute Membership` m where m.institute = %s and m.role_in_institute = 'Student' and {active_membership_sql('m')}",
		(institute,),
	)


# ---------------------------------------------------------------------------
# which institute a new record belongs to
# ---------------------------------------------------------------------------
def institute_for_student(student: str) -> str:
	"""The institute for a record about a student: their active institute when they are a student there, else the first institute where
	they are a student, else any institute where they have a membership, else the default institute."""
	memberships = active_memberships(student)
	current = active_institute(student)
	if current and any(m.institute == current and m.role == STUDENT for m in memberships):
		return current
	for m in memberships:
		if m.role == STUDENT:
			return m.institute
	if memberships:
		return memberships[0].institute
	return default_institute() or ensure_default_institute()


def institute_for_class(class_name: str | None) -> str | None:
	return frappe.db.get_value("Lab Class", class_name, "institute") if class_name else None


def stamp_institute(doc, method=None) -> None:
	"""before_insert hook for the records that carry an institute (see hooks.py). Never overwrites a value that was given."""
	if doc.get("institute"):
		return
	doctype = doc.doctype
	institute = None
	if doctype == "Lab Test":
		classes = [r.lab_class for r in doc.get("classes") or []]
		institute = institute_for_class(classes[0]) if classes else None
		institute = institute or active_institute(doc.teacher or frappe.session.user)
	elif doctype == "Lab Test Attempt":
		institute = frappe.db.get_value("Lab Test", doc.test, "institute")
		institute = institute or institute_for_student(doc.student)
	elif doctype == "Lab Certificate":
		institute = institute_for_class(doc.get("lab_class")) or institute_for_student(doc.student)
	elif doc.get("student"):
		institute = institute_for_student(doc.student)
	doc.institute = institute or default_institute() or ensure_default_institute()


# ---------------------------------------------------------------------------
# roles follow memberships
# ---------------------------------------------------------------------------
def sync_roles(user: str) -> None:
	"""Give the user the Code Lab roles their active memberships call for, and take away the ones no active membership calls for.

	Only the four Code Lab roles are touched, and only for a user who has at least one membership record (a legacy account with
	none keeps what it has until sync_legacy_user gives it memberships)."""
	if user in ("Administrator", "Guest") or not frappe.db.exists("User", user) or not has_any_membership(user):
		return
	wanted = {ROLE_FOR[m.role] for m in active_memberships(user)}
	have = set(frappe.get_all("Has Role", filters={"parent": user, "parenttype": "User"}, pluck="role"))
	managed = set(ROLE_FOR.values())
	add = wanted - have
	remove = (have & managed) - wanted
	if not add and not remove:
		return
	doc = frappe.get_doc("User", user)
	for row in list(doc.roles):
		if row.role in remove:
			doc.remove(row)
	for role in sorted(add):
		doc.append("roles", {"role": role})
	doc.flags.codelab_syncing = True
	doc.save(ignore_permissions=True)


def sync_legacy_user(doc, method=None) -> None:
	"""User on_update hook: a Code Lab role that the account holds but has never had a membership for (given in the desk, by an old import,
	by a script) gets that membership in the default institute, so it keeps working. A role the user has any membership record for, even an
	ended one, is never recreated: ending a membership must stay ended. The Institute Admin role is never given this way."""
	if doc.flags.get("codelab_syncing") or doc.name in ("Administrator", "Guest"):
		return
	held = {r.role for r in doc.roles}
	wanted = [
		m
		for m, r in ROLE_FOR.items()
		if r in held and m != INSTITUTE_ADMIN and not frappe.db.exists("Lab Institute Membership", {"user": doc.name, "role_in_institute": m})
	]
	if not wanted:
		return
	institute = default_institute() or ensure_default_institute()
	for role in wanted:
		add_membership(doc.name, institute, role, note=_("Created automatically for an existing account."))


def handle_for(user: str) -> str:
	"""What a teacher sees to tell one student from another: the username (made up for the account if it had none). Never the email."""
	return frappe.db.get_value("User", user, "username") or user


def handles_for(users) -> dict[str, str]:
	"""handle_for for many users in one query: {user: username or user}."""
	users = list(set(users))
	if not users:
		return {}
	found = dict(frappe.get_all("User", filters={"name": ["in", users]}, fields=["name", "username"], as_list=True))
	return {u: found.get(u) or u for u in users}


def resolve_handle(value) -> str | None:
	"""A user from an exact email or an exact username (nothing partial). The inverse of handle_for, for what the page sends back."""
	if not value or not isinstance(value, str):
		return None
	value = value.strip()
	if frappe.db.exists("User", value):
		return value
	return frappe.db.get_value("User", {"username": value.lower()}, "name")


def ensure_username(user: str, role: str = STUDENT) -> str | None:
	"""Give a Code Lab account without a username one (st_<firstname> / te_<firstname>, see roster_csv.make_username). Idempotent; never
	changes a username that exists, never touches platform admins. Teachers see students by username only, so every account needs one."""
	if user in ("Administrator", "Guest") or not frappe.db.exists("User", user):
		return None
	current = frappe.db.get_value("User", user, "username")
	if current:
		return current
	from codelab.accounts import username_taken
	from codelab.roster_csv import make_username

	full_name = frappe.db.get_value("User", user, "full_name") or user.split("@")[0]
	name = make_username(full_name, "Teacher" if role in (TEACHER, INSTITUTE_ADMIN, CERTIFICATE_MANAGER) else "Student", username_taken)
	frappe.db.set_value("User", user, "username", name, update_modified=False)
	return name


def add_membership(user: str, institute: str, role: str, *, is_practice: int = 0, note: str | None = None, start_date=None, end_date=None) -> str:
	"""Create the membership, or reactivate the ended one for the same (user, institute, role). Returns its name."""
	if not is_platform_admin(user):
		ensure_username(user, role)
	existing = frappe.db.get_value("Lab Institute Membership", {"user": user, "institute": institute, "role_in_institute": role}, "name")
	if existing:
		doc = frappe.get_doc("Lab Institute Membership", existing)
		doc.status = ACTIVE
		doc.end_date = end_date
		if start_date:
			doc.start_date = start_date
		if note:
			doc.note = note
		doc.is_practice = int(is_practice)
		doc.save(ignore_permissions=True)
		return doc.name
	doc = frappe.get_doc(
		{
			"doctype": "Lab Institute Membership",
			"user": user,
			"institute": institute,
			"role_in_institute": role,
			"status": ACTIVE,
			"is_practice": int(is_practice),
			"note": note,
			"start_date": start_date,
			"end_date": end_date,
		}
	)
	doc.insert(ignore_permissions=True)
	return doc.name


def end_membership(name: str) -> None:
	doc = frappe.get_doc("Lab Institute Membership", name)
	if doc.status != ENDED:
		doc.status = ENDED
		doc.save(ignore_permissions=True)


def expire_memberships() -> int:
	"""Hourly: memberships whose end date has passed become Ended (access was already gone; this keeps the records and roles honest)."""
	today = nowdate()
	# "is set" matters: Frappe reads an empty date as the oldest date in a "<" filter, which would end every open-ended membership.
	names = frappe.get_all(
		"Lab Institute Membership",
		filters=[["status", "=", ACTIVE], ["end_date", "is", "set"], ["end_date", "<", today]],
		pluck="name",
	)
	for name in names:
		end_membership(name)
	return len(names)


# ---------------------------------------------------------------------------
# attaching data that existed before institutes (the migration, safe to run again)
# ---------------------------------------------------------------------------
DATA_DOCTYPES = (
	"Lab Class",
	"Lab Test",
	"Lab Test Attempt",
	"Lab Task Attempt",
	"Lab Task Progress",
	"Lab Badge Award",
	"Lab Certificate",
)


def attach_existing_data() -> dict:
	"""Give everything that has no institute the default institute, and every Code Lab user without a membership the matching
	memberships there. Adds only: nothing is removed or rewritten, a row that already has an institute is skipped, so running it again
	changes nothing. Returns what it did, for the log and the tests."""
	institute = ensure_default_institute()
	done = {"institute": institute}

	# Users: one membership per Code Lab role they hold and have no membership record for yet.
	created = 0
	role_rows = frappe.get_all(
		"Has Role", filters={"parenttype": "User", "role": ["in", list(ROLE_FOR.values())]}, fields=["parent", "role"]
	)
	reverse = {v: k for k, v in ROLE_FOR.items()}
	by_user: dict[str, set] = {}
	for row in role_rows:
		by_user.setdefault(row.parent, set()).add(reverse[row.role])
	for user, roles in by_user.items():
		if user in ("Administrator", "Guest"):
			continue
		for role in sorted(roles):
			if role == INSTITUTE_ADMIN or frappe.db.exists("Lab Institute Membership", {"user": user, "role_in_institute": role}):
				continue
			add_membership(user, institute, role, note=_("Created when institutes were introduced."))
			created += 1
	done["memberships_created"] = created
	named = 0
	for user in frappe.db.sql_list("select distinct user from `tabLab Institute Membership`"):
		if not frappe.db.get_value("User", user, "username") and not is_platform_admin(user):
			roles = frappe.db.sql_list("select role_in_institute from `tabLab Institute Membership` where user = %s", user)
			named += bool(ensure_username(user, TEACHER if any(r != STUDENT for r in roles) else STUDENT))
	done["usernames_created"] = named

	# Rows: class first (tests, attempts and certificates follow their class or their test where there is one).
	for doctype in DATA_DOCTYPES:
		table = f"`tab{doctype}`"
		n = frappe.db.sql(f"select count(*) from {table} where institute is null or institute = ''")[0][0]
		if n:
			frappe.db.sql(f"update {table} set institute = %s where institute is null or institute = ''", (institute,))
		done[doctype] = int(n)
	return done


SCHOOLS = (("AFWAN", "Afwan English Medium School"), ("TECHETHICA", "TechEthica Islamic Tech Academy"))


def set_up_hira_and_schools() -> dict:
	"""The platform owner and the two existing schools, as institutes. Adds only and is safe to run again:
	* the default institute is renamed to "Hira Computing Systems" if it still has the first migration's name (a name someone chose is kept);
	* an institute is created for each existing school that has none (matched by its code), linked to the certificate look it already has.
	No class, person or row is moved here: move a class with `bench codelab-move-class`, after checking its dry run."""
	done = {"renamed": False, "created": []}
	default = default_institute()
	if default and frappe.db.get_value("Lab Institute", default, "title") == LEGACY_DEFAULT_TITLE:
		frappe.db.set_value("Lab Institute", default, "title", DEFAULT_TITLE)
		done["renamed"] = True
	for code, title in SCHOOLS:
		if frappe.db.exists("Lab Institute", code) or frappe.db.exists("Lab Institute", {"title": title}):
			continue
		frappe.get_doc(
			{
				"doctype": "Lab Institute",
				"code": code,
				"title": title,
				"status": ACTIVE,
				"certificate_organisation": frappe.db.get_value("Lab Organisation", {"title": title}, "name"),
			}
		).insert(ignore_permissions=True)
		done["created"].append(code)
	return done
