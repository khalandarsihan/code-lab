"""Whitelisted API for managing institutes, memberships, classes and rosters. Re-exported from codelab.api.

Who may do what (always decided here, never by the page):

* **Platform admin** (System Manager): create, edit and suspend institutes, set their branding and signatory, add the first Institute
  Admin, see usage; and everything an Institute Admin can do, in any institute (the one they have open, or the one named).
* **Institute Admin**: their own institute only (the one they have open): its classes, memberships, rosters, contact details and the look
  of its certificates (not the signatory, the ID prefix, the plan or the status).
* **Teacher**: the page of a class they teach; its roster only if the institute allows teachers to edit rosters.

A thing in another institute answers 404, like one that does not exist. Every change writes a line in the audit log (codelab/audit.py).
"""

import frappe
from frappe import _
from frappe.utils import cint, getdate

from codelab import audit
from codelab import institutes as inst
from codelab.exceptions import InvalidAttempt
from codelab.guards import require_user, text_arg
from codelab.permissions import in_staff_view, is_admin

MAX_PEOPLE = 500
BRANDING_FIELDS = ("short_name", "tagline_line_1", "tagline_line_2", "accent_primary", "accent_secondary", "footer_text")
PLATFORM_BRANDING_FIELDS = ("signatory_name", "signatory_title", "id_prefix")
CONTACT_FIELDS = ("address", "contact_name", "contact_email", "contact_phone")
PLATFORM_FIELDS = ("plan", "max_students", "max_teachers", "teachers_may_edit_rosters")


# ---------------------------------------------------------------------------
# who is asking
# ---------------------------------------------------------------------------
def _not_found(what: str = "That"):
	frappe.throw(_("{0} was not found.").format(what), frappe.DoesNotExistError)


def _require_platform_admin() -> str:
	user = require_user()
	if not is_admin(user):
		frappe.throw(_("Only the platform administrator can do this."), frappe.PermissionError)
	return user


def _require_institute_admin(institute=None) -> tuple[str, str]:
	"""(user, institute): the platform admin for the institute they name (or have open), an Institute Admin for their own. Else refused."""
	user = require_user()
	if is_admin(user):
		institute = (text_arg(institute, "institute", 140) if institute else None) or inst.active_institute(user)
		if not institute or not frappe.db.exists("Lab Institute", institute):
			frappe.throw(_("Choose an institute first."), frappe.DoesNotExistError)
		return user, institute
	if inst.INSTITUTE_ADMIN not in inst.active_roles(user):
		frappe.throw(_("Only an institute administrator can do this."), frappe.PermissionError)
	mine = inst.active_institute(user)
	if institute and institute != mine:
		_not_found(_("Institute"))
	return user, mine


def _class_in(institute: str, class_name) -> frappe._dict:
	class_name = text_arg(class_name, "class_name", 140)
	row = frappe.db.get_value("Lab Class", class_name, ["name", "institute"], as_dict=True)
	if not row or row.institute != institute:
		_not_found(_("Class"))
	return row


def _person_row(user: str, handle: bool = False) -> dict:
	"""A person for a list. `handle=True` (what a teacher gets): the username stands in for the account name, so no email leaves the server."""
	row = frappe.db.get_value("User", user, ["name", "full_name", "username", "enabled"], as_dict=True) or frappe._dict(name=user)
	return {"user": (row.get("username") or row.name) if handle else row.name, "full_name": row.get("full_name") or row.name, "username": row.get("username") or "", "enabled": bool(row.get("enabled", 1))}


# ---------------------------------------------------------------------------
# institutes (platform admin) and their usage
# ---------------------------------------------------------------------------
def _counts(institute: str) -> dict:
	"""Active people and classes of an institute. Practice (intern) accounts are counted apart, never as real students or teachers."""
	rows = frappe.db.sql(
		f"""
		select m.role_in_institute, m.is_practice, count(distinct m.user)
		from `tabLab Institute Membership` m
		where m.institute = %s and {inst.active_membership_sql('m')}
		group by m.role_in_institute, m.is_practice
		""",
		(institute,),
	)
	out = {"students": 0, "teachers": 0, "admins": 0, "certificate_managers": 0, "practice_students": 0, "practice_teachers": 0}
	key = {inst.STUDENT: "students", inst.TEACHER: "teachers", inst.INSTITUTE_ADMIN: "admins", inst.CERTIFICATE_MANAGER: "certificate_managers"}
	for role, practice, n in rows:
		name = key[role]
		if practice and role in (inst.STUDENT, inst.TEACHER):
			name = f"practice_{name}"
		out[name] += int(n)
	out["classes"] = frappe.db.count("Lab Class", {"institute": institute, "status": "Active", "is_practice": 0})
	out["practice_classes"] = frappe.db.count("Lab Class", {"institute": institute, "status": "Active", "is_practice": 1})
	out["archived_classes"] = frappe.db.count("Lab Class", {"institute": institute, "status": "Archived"})
	return out


def _institute_row(doc, counts=True) -> dict:
	row = {
		"name": doc.name,
		"title": doc.title,
		"code": doc.code,
		"status": doc.status,
		"is_default": bool(doc.is_default),
		"address": doc.address or "",
		"contact_name": doc.contact_name or "",
		"contact_email": doc.contact_email or "",
		"contact_phone": doc.contact_phone or "",
		"plan": doc.plan or "",
		"max_students": doc.max_students or 0,
		"max_teachers": doc.max_teachers or 0,
		"teachers_may_edit_rosters": bool(doc.teachers_may_edit_rosters),
		"certificate_organisation": doc.certificate_organisation,
	}
	if counts:
		row["counts"] = _counts(doc.name)
		c = row["counts"]
		row["warnings"] = [
			w
			for w, over in (
				("students", row["max_students"] and c["students"] > row["max_students"]),
				("teachers", row["max_teachers"] and c["teachers"] > row["max_teachers"]),
			)
			if over
		]
	return row


def _branding(organisation: str | None) -> dict:
	fields = BRANDING_FIELDS + PLATFORM_BRANDING_FIELDS + ("title", "logo", "signature_image")
	if not organisation:
		return {f: "" for f in fields}
	values = frappe.db.get_value("Lab Organisation", organisation, list(fields), as_dict=True) or {}
	return {f: (values.get(f) or "") for f in fields}


@frappe.whitelist(allow_guest=True)
def list_institutes():
	"""Platform admin: every institute with its status, plan limits and a usage summary (active students, teachers, classes)."""
	_require_platform_admin()
	docs = frappe.get_all("Lab Institute", pluck="name", order_by="title asc")
	return [_institute_row(frappe.get_doc("Lab Institute", n)) for n in docs]


def _admins_of(institute: str) -> list[dict]:
	users = frappe.db.sql_list(
		f"select distinct m.user from `tabLab Institute Membership` m where m.institute = %s and m.role_in_institute = 'Institute Admin' and {inst.active_membership_sql('m')}",
		(institute,),
	)
	return [_person_row(u) for u in users]


@frappe.whitelist(allow_guest=True)
def get_institute(institute=None):
	"""One institute in full, for its edit form: details, limits, the certificate branding and who its administrators are.
	A platform admin names the institute; an Institute Admin gets their own (the signatory, prefix and plan are shown but read only)."""
	user = require_user()
	if not is_admin(user):
		_user, institute = _require_institute_admin(institute)
	else:
		institute = text_arg(institute, "institute", 140) if institute else inst.active_institute(user)
	if not institute or not frappe.db.exists("Lab Institute", institute):
		_not_found(_("Institute"))
	doc = frappe.get_doc("Lab Institute", institute)
	return {
		**_institute_row(doc),
		"branding": _branding(doc.certificate_organisation),
		"admins": _admins_of(doc.name),
		"can_edit_platform_fields": is_admin(user),
	}


def _clean(data: dict, key: str, max_length: int = 300) -> str:
	value = data.get(key)
	if value is None:
		return ""
	if not isinstance(value, str) or len(value) > max_length:
		raise InvalidAttempt(_("{0} is not valid.").format(key))
	return value.strip()


def _json(value) -> dict:
	if isinstance(value, str):
		try:
			value = frappe.parse_json(value)
		except ValueError:
			raise InvalidAttempt(_("The details are not valid.")) from None
	if not isinstance(value, dict):
		raise InvalidAttempt(_("The details are not valid."))
	return value


def _ensure_organisation(doc, branding: dict, platform: bool) -> None:
	"""The branding lives in a Lab Organisation (what certificates are drawn from). Create one for the institute when it has none."""
	organisation = doc.certificate_organisation
	changes = {k: _clean(branding, k) for k in BRANDING_FIELDS if k in branding}
	if platform:
		changes.update({k: _clean(branding, k) for k in PLATFORM_BRANDING_FIELDS if k in branding})
	if not organisation:
		if not changes and not platform:
			return
		org = frappe.get_doc(
			{
				"doctype": "Lab Organisation",
				"title": (changes.get("short_name") or doc.title)[:140],
				"short_name": changes.get("short_name") or doc.title,
				"accent_primary": changes.get("accent_primary") or "#7B27C4",
				"accent_secondary": changes.get("accent_secondary") or "#20293A",
				"signatory_name": changes.get("signatory_name") or "To be set",
				**{k: v for k, v in changes.items() if k not in ("accent_primary", "accent_secondary", "signatory_name") and v},
			}
		)
		# the title is unique: make it so for an institute that shares a name with an older organisation
		if frappe.db.exists("Lab Organisation", {"title": org.title}):
			org.title = f"{org.title} ({doc.code})"
		org.insert(ignore_permissions=True)
		doc.certificate_organisation = org.name
		return
	if not changes:
		return
	org = frappe.get_doc("Lab Organisation", organisation)
	for key, value in changes.items():
		if key in ("accent_primary", "accent_secondary") and not value:
			continue
		if key == "signatory_name" and not value:
			continue
		org.set(key, value or None)
	org.save(ignore_permissions=True)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def save_institute(data, institute=None):
	"""Create (platform admin, no `institute`) or change an institute.

	data: title, code (when creating), status (platform admin), address, contact_name, contact_email, contact_phone, plan, max_students,
	max_teachers, teachers_may_edit_rosters (platform admin), and `branding`: short_name, tagline_line_1, tagline_line_2, accent_primary,
	accent_secondary, footer_text (an Institute Admin may change these) and signatory_name, signatory_title, id_prefix (platform admin only).
	An Institute Admin's attempt to send a platform-only field is refused, not silently ignored."""
	user = require_user()
	data = _json(data)
	platform = is_admin(user)
	if institute or not platform:
		_u, institute = _require_institute_admin(institute) if not platform else (user, text_arg(institute, "institute", 140))
		if not frappe.db.exists("Lab Institute", institute):
			_not_found(_("Institute"))
		doc = frappe.get_doc("Lab Institute", institute)
		created = False
	else:
		_require_platform_admin()
		doc = frappe.new_doc("Lab Institute")
		doc.code = _clean(data, "code", 20)
		created = True

	branding = _json(data.get("branding") or {})
	if not platform:
		blocked = [k for k in data if k in PLATFORM_FIELDS or k in ("status", "code", "title")] + [k for k in branding if k in PLATFORM_BRANDING_FIELDS]
		if blocked:
			frappe.throw(_("Only the platform administrator can change: {0}.").format(", ".join(sorted(blocked))), frappe.PermissionError)

	before = {k: doc.get(k) for k in ("title", "status", "plan", "max_students", "max_teachers")}
	if "title" in data:
		doc.title = _clean(data, "title", 140)
	for key in CONTACT_FIELDS:
		if key in data:
			doc.set(key, _clean(data, key, 500))
	if platform:
		if "status" in data and data["status"] in (inst.ACTIVE, inst.SUSPENDED):
			doc.status = data["status"]
		if "plan" in data:
			doc.plan = _clean(data, "plan", 140)
		for key in ("max_students", "max_teachers"):
			if key in data:
				doc.set(key, max(cint(data[key]), 0))
		if "teachers_may_edit_rosters" in data:
			doc.teachers_may_edit_rosters = 1 if cint(data["teachers_may_edit_rosters"]) else 0
	_ensure_organisation(doc, branding, platform)
	doc.save(ignore_permissions=True) if not created else doc.insert(ignore_permissions=True)

	changed = [k for k, v in before.items() if (doc.get(k) or None) != (v or None)]
	audit.log("institute created" if created else "institute changed", doc.name, "Lab Institute", doc.name, ", ".join(changed) if changed else None)
	return get_institute(doc.name) if platform else get_institute()


@frappe.whitelist(allow_guest=True, methods=["POST"])
def set_institute_status(institute, status):
	"""Platform admin: suspend an institute (its people cannot reach its data; nothing is deleted) or activate it again."""
	_require_platform_admin()
	institute = text_arg(institute, "institute", 140)
	if status not in (inst.ACTIVE, inst.SUSPENDED) or not frappe.db.exists("Lab Institute", institute):
		raise InvalidAttempt(_("The status is not valid."))
	frappe.db.set_value("Lab Institute", institute, "status", status)
	audit.log(f"institute {status.lower()}", institute, "Lab Institute", institute)
	return {"institute": institute, "status": status}


def _find_user(identifier: str) -> str | None:
	"""A user by exact email (their name) or exact username. Never a partial match."""
	return inst.resolve_handle(identifier)


@frappe.whitelist(allow_guest=True, methods=["POST"])
def add_institute_admin(institute, user, full_name=None):
	"""Platform admin: make an existing user (by email or username) an Institute Admin of the institute, or create the account first.

	A new account needs an email and a full name; it gets a one-time temporary password that must be changed at the first sign-in. The
	password is in the answer once, is never written to a log or stored, and is not emailed."""
	_require_platform_admin()
	institute = text_arg(institute, "institute", 140)
	if not frappe.db.exists("Lab Institute", institute):
		_not_found(_("Institute"))
	identifier = text_arg(user, "user", 140)
	found = _find_user(identifier)
	password = None
	if not found:
		from codelab.accounts import create_account

		if "@" not in identifier or not full_name:
			raise InvalidAttempt(_("There is no such user. To create one, give an email address and a full name."))
		found, password = create_account(text_arg(full_name, "full_name", 140), email=identifier)
	name = inst.add_membership(found, institute, inst.INSTITUTE_ADMIN)
	audit.log("institute admin added", institute, "Lab Institute Membership", name, found)
	out = {"user": found, "membership": name, "created_account": bool(password)}
	if password:
		out["temporary_password"] = password
	return out


# ---------------------------------------------------------------------------
# the Institute Admin's overview, memberships
# ---------------------------------------------------------------------------
def _class_row(row) -> dict:
	teachers = [row.teacher] + [t for t in frappe.get_all("Lab Class Teacher", filters={"parent": row.name, "parenttype": "Lab Class"}, pluck="teacher", order_by="idx") if t != row.teacher]
	students = inst.class_roster([row.name])[row.name]
	return {
		"name": row.name,
		"title": row.title,
		"grade": row.grade,
		"academic_year": row.academic_year,
		"status": row.status or "Active",
		"is_practice": bool(row.is_practice),
		"issuing_organisation": row.issuing_organisation,
		"teachers": [_person_row(t) for t in teachers],
		"student_count": len(students),
	}


def _classes(institute: str, include_archived: bool = True) -> list[dict]:
	filters = {"institute": institute}
	if not include_archived:
		filters["status"] = "Active"
	rows = frappe.get_all(
		"Lab Class", filters=filters, fields=["name", "title", "grade", "academic_year", "status", "is_practice", "teacher", "issuing_organisation"], order_by="status asc, academic_year desc, grade asc, title asc"
	)
	return [_class_row(r) for r in rows]


@frappe.whitelist(allow_guest=True)
def get_institute_admin_overview(institute=None):
	"""The institute admin's home: the institute, its usage, its classes (archived ones marked) and its people counts."""
	_user, institute = _require_institute_admin(institute)
	doc = frappe.get_doc("Lab Institute", institute)
	return {"institute": _institute_row(doc), "classes": _classes(institute)}


@frappe.whitelist(allow_guest=True)
def list_memberships(role=None, status=None, search=None, institute=None, limit=200):
	"""The memberships of the institute with the person's name and username. Filter by role, status (Active or Ended) and a search text."""
	_user, institute = _require_institute_admin(institute)
	conditions, values = ["m.institute = %s"], [institute]
	if role:
		if role not in inst.MEMBERSHIP_ROLES:
			raise InvalidAttempt(_("The role is not valid."))
		conditions.append("m.role_in_institute = %s")
		values.append(role)
	if status:
		if status not in (inst.ACTIVE, inst.ENDED):
			raise InvalidAttempt(_("The status is not valid."))
		conditions.append(f"({'' if status == inst.ACTIVE else 'not '}{inst.active_membership_sql('m')})")
	if search:
		like = f"%{text_arg(search, 'search', 80)}%"
		conditions.append("(u.full_name like %s or u.username like %s or u.name like %s)")
		values += [like, like, like]
	limit = min(max(cint(limit) or 200, 1), MAX_PEOPLE)
	rows = frappe.db.sql(
		f"""
		select m.name, m.user, u.full_name, u.username, m.role_in_institute as role, m.status, m.is_practice, m.start_date, m.end_date, m.note,
			{inst.active_membership_sql('m')} as is_active
		from `tabLab Institute Membership` m inner join `tabUser` u on u.name = m.user
		where {' and '.join(conditions)}
		order by u.full_name asc, m.role_in_institute asc limit {limit}
		""",
		values,
		as_dict=True,
	)
	courses = _courses_of([r.name for r in rows])
	return [
		{
			"name": r.name,
			"user": r.user,
			"full_name": r.full_name or r.user,
			"username": r.username or "",
			"role": r.role,
			"status": r.status,
			"active": bool(r.is_active),
			"is_practice": bool(r.is_practice),
			"start_date": str(r.start_date) if r.start_date else None,
			"end_date": str(r.end_date) if r.end_date else None,
			"courses": courses.get(r.name, []),  # empty = every course (only students are limited)
			"note": r.note or "",
		}
		for r in rows
	]


@frappe.whitelist(allow_guest=True, methods=["POST"])
def save_membership(user, role, is_practice=0, note=None, start_date=None, end_date=None, institute=None):
	"""Give a user (by email or username) a role in the institute, or set an ended membership active again. One membership per
	(user, role); a second role is a second membership. Passing the plan limit only adds a warning."""
	actor, institute = _require_institute_admin(institute)
	if role not in inst.MEMBERSHIP_ROLES:
		raise InvalidAttempt(_("The role is not valid."))
	found = _find_user(text_arg(user, "user", 140))
	if not found or found in ("Administrator", "Guest"):
		frappe.throw(_("There is no user with that email or username."), frappe.DoesNotExistError)
	existed = frappe.db.exists("Lab Institute Membership", {"user": found, "institute": institute, "role_in_institute": role})
	name = inst.add_membership(
		found, institute, role, is_practice=cint(is_practice), note=(note or "").strip()[:500] or None,
		start_date=getdate(start_date) if start_date else None, end_date=getdate(end_date) if end_date else None,
	)  # fmt: skip
	audit.log("membership changed" if existed else "membership added", institute, "Lab Institute Membership", name, f"{found}: {role}")
	return {"membership": name, "warnings": _counts_warnings(institute)}


def _courses_of(memberships: list[str]) -> dict[str, list[str]]:
	out: dict[str, list[str]] = {}
	if memberships:
		for row in frappe.get_all("Lab Membership Course", filters={"parent": ["in", memberships], "parenttype": "Lab Institute Membership"}, fields=["parent", "course"], order_by="idx asc"):
			out.setdefault(row.parent, []).append(row.course)
	return out


@frappe.whitelist(allow_guest=True)
def list_course_choices():
	"""The published courses an institute admin can give to a student (slug, title, grade band)."""
	_require_institute_admin()
	rows = frappe.get_all("Lab Course", filters={"is_published": 1}, fields=["name", "title", "grade_band", "sequence"], order_by="sequence asc, title asc")
	return [{"slug": r.name, "title": r.title, "grade_band": r.grade_band or ""} for r in rows]


@frappe.whitelist(allow_guest=True, methods=["POST"])
def set_membership_courses(memberships, courses, institute=None):
	"""Choose the courses of one or more *student* memberships of the institute. `memberships` and `courses` are JSON lists. An empty
	`courses` list gives back every course. Takes effect at once; progress already made is kept."""
	import json

	actor, institute = _require_institute_admin(institute)
	try:
		names, chosen = json.loads(memberships), json.loads(courses)
	except (TypeError, ValueError):
		raise InvalidAttempt(_("The request is not valid.")) from None
	if not isinstance(names, list) or not isinstance(chosen, list) or not names or len(names) > MAX_PEOPLE or len(chosen) > 200:
		raise InvalidAttempt(_("Choose the people and the courses."))
	chosen = list(dict.fromkeys(str(c) for c in chosen))
	for course in chosen:
		if not frappe.db.exists("Lab Course", {"name": course, "is_published": 1}):
			raise InvalidAttempt(_("Course {0} was not found.").format(course))
	done = 0
	for name in dict.fromkeys(str(n) for n in names):
		row = frappe.db.get_value("Lab Institute Membership", name, ["name", "institute", "user", "role_in_institute"], as_dict=True)
		if not row or row.institute != institute:
			_not_found(_("Membership"))
		if row.role_in_institute != inst.STUDENT:
			raise InvalidAttempt(_("Only students can be given a list of courses."))
		doc = frappe.get_doc("Lab Institute Membership", name)
		doc.set("courses", [{"course": c} for c in chosen])
		doc.save(ignore_permissions=True)
		audit.log("student courses changed", institute, "Lab Institute Membership", name, f"{row.user}: {', '.join(chosen) or 'all courses'}")
		done += 1
	return {"changed": done, "courses": chosen}


@frappe.whitelist(allow_guest=True)
def search_users(query, limit=8):
	"""Suggestions while typing a name in *Add a role*. The platform admin searches every account. An institute admin searches only the
	people already in their institute (any role, any status), never other schools' accounts: to add someone from elsewhere they type
	the exact email or username."""
	user, institute = _require_institute_admin()
	text = (query or "").strip()
	if len(text) < 2:
		return []
	text = text_arg(text, "query", 80)
	like = f"%{text}%"
	limit = min(max(cint(limit) or 8, 1), 20)
	where = "u.enabled = 1 and u.name not in ('Administrator', 'Guest') and (u.full_name like %s or u.username like %s or u.name like %s)"
	values = [like, like, like]
	scope = ""
	if not is_admin(user):
		scope = "and exists (select 1 from `tabLab Institute Membership` m where m.user = u.name and m.institute = %s)"
		values.append(institute)
	rows = frappe.db.sql(
		f"select u.name, u.full_name, u.username from `tabUser` u where {where} {scope} order by u.full_name asc limit {limit}",
		values,
		as_dict=True,
	)
	return [{"user": inst.handle_for(r.name), "full_name": r.full_name or r.name, "username": r.username or ""} for r in rows]


@frappe.whitelist(allow_guest=True, methods=["POST"])
def reset_member_passwords(memberships, institute=None):
	"""Give the people on these memberships a new one-time temporary password (JSON list of membership names, at most 200).

	The passwords are in the answer once and nowhere else (the audit log records only who was reset). Each person must change theirs at the
	next sign-in. An institute admin may reset students, teachers and certificate managers of their institute, and only accounts that belong
	to this institute alone: an account that also has a role at another school, or is a platform administrator, is refused (the platform
	admin can reset any). Institute admins' own passwords are reset by the platform admin."""
	import json

	from codelab import accounts

	actor, institute = _require_institute_admin(institute)
	try:
		names = json.loads(memberships)
	except (TypeError, ValueError):
		raise InvalidAttempt(_("The request is not valid.")) from None
	if not isinstance(names, list) or not names or len(names) > 200:
		raise InvalidAttempt(_("Choose the people (at most 200 at a time)."))
	platform = is_admin(actor)
	plan = []
	for name in dict.fromkeys(str(n) for n in names):
		row = frappe.db.get_value("Lab Institute Membership", name, ["name", "institute", "user", "role_in_institute"], as_dict=True)
		if not row or row.institute != institute:
			_not_found(_("Membership"))
		if not frappe.db.get_value("User", row.user, "enabled") or row.user in ("Administrator", "Guest"):
			raise InvalidAttempt(_("{0} cannot be reset.").format(inst.handle_for(row.user)))
		if not platform:
			if row.role_in_institute == inst.INSTITUTE_ADMIN or inst.is_platform_admin(row.user):
				raise InvalidAttempt(_("Only the platform administrator can reset an administrator's password."))
			elsewhere = frappe.db.exists("Lab Institute Membership", {"user": row.user, "institute": ["!=", institute]})
			if elsewhere:
				raise InvalidAttempt(_("{0} also belongs to another institute. Ask the platform administrator to reset the password.").format(inst.handle_for(row.user)))
		plan.append(row)
	done, seen = [], set()
	for row in plan:
		if row.user in seen:
			continue
		seen.add(row.user)
		password = accounts.reset_password(row.user)
		full_name = frappe.db.get_value("User", row.user, "full_name") or row.user
		audit.log("password reset", institute, "Lab Institute Membership", row.name, inst.handle_for(row.user))
		done.append({"username": inst.handle_for(row.user), "full_name": full_name, "role": row.role_in_institute, "temporary_password": password})
	return {"reset": done}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def set_membership_access(memberships, end_date=None):
	"""Bring ended memberships back and set their last day, for one or many memberships of the institute (JSON list of names, at most 500).

	An empty `end_date` means "no last day". A last day in the past is refused. Roles, practice flag, note and the student's course list
	stay as they were. An institute admin cannot change an administrator's access; the platform admin can."""
	import json

	actor, institute = _require_institute_admin(institute=None)
	try:
		names = json.loads(memberships)
	except (TypeError, ValueError):
		raise InvalidAttempt(_("The request is not valid.")) from None
	if not isinstance(names, list) or not names or len(names) > MAX_PEOPLE:
		raise InvalidAttempt(_("Choose the people."))
	last_day = getdate(end_date) if end_date else None
	if last_day and last_day < getdate():
		raise InvalidAttempt(_("The last day cannot be in the past."))
	platform = is_admin(actor)
	rows = []
	for name in dict.fromkeys(str(n) for n in names):
		row = frappe.db.get_value("Lab Institute Membership", name, ["name", "institute", "user", "role_in_institute", "is_practice"], as_dict=True)
		if not row or row.institute != institute:
			_not_found(_("Membership"))
		if row.role_in_institute == inst.INSTITUTE_ADMIN and not platform:
			raise InvalidAttempt(_("Only the platform administrator can change an administrator's access."))
		rows.append(row)
	for row in rows:
		inst.add_membership(row.user, institute, row.role_in_institute, is_practice=row.is_practice, end_date=last_day)
		audit.log("membership dates changed", institute, "Lab Institute Membership", row.name, f"{inst.handle_for(row.user)}: {last_day or 'no last day'}")
	return {"changed": len(rows), "warnings": _counts_warnings(institute)}


@frappe.whitelist(allow_guest=True)
def list_institute_students(search=None, limit=500):
	"""Every active student of the institute, in a class or not: name, username, classes, the courses they may open, progress in each
	course and when they were last active. The same shape as a class overview, so the student panel works for both."""
	from codelab import api as app

	_user, institute = _require_institute_admin()
	students = inst.institute_students(institute)
	text = (search or "").strip().lower()
	people = {u.name: u for u in frappe.get_all("User", filters={"name": ["in", students or [""]]}, fields=["name", "full_name", "user_image", "username"])}
	if text:
		students = [s for s in students if text in (people[s].full_name or "").lower() or text in (people[s].username or "").lower() or text in s.lower()]
	students = sorted(students, key=lambda s: (people[s].full_name or s).lower())[: min(max(cint(limit) or 500, 1), MAX_PEOPLE)]
	teaching = app._teaching_courses()
	completed = app._completed_by_student_course(students)
	last_active = app._last_active(students)
	handles = inst.handles_for(students)
	titles = {c.name: c.title for c in frappe.get_all("Lab Class", filters={"institute": institute}, fields=["name", "title"])}
	in_classes: dict[str, list[str]] = {}
	for cls_name, members in inst.class_roster(list(titles)).items():
		for member in members:
			in_classes.setdefault(member, []).append(titles[cls_name])
	memberships = {
		m.user: m
		for m in frappe.get_all("Lab Institute Membership", filters={"institute": institute, "role_in_institute": inst.STUDENT, "user": ["in", students or [""]]}, fields=["name", "user", "is_practice"])
	}
	assigned = _courses_of([m.name for m in memberships.values()])
	total_tasks = sum(tasks for _c, tasks in teaching)
	rows = []
	for student in students:
		per_course = {c.name: {"completed_tasks": completed.get((student, c.name), 0), "percent": app.stats.percent(completed.get((student, c.name), 0), tasks)} for c, tasks in teaching}
		done = sum(x["completed_tasks"] for x in per_course.values())
		rows.append(
			{
				"user": handles[student],
				"full_name": people[student].full_name or student,
				"image": people[student].user_image or None,
				"completed_tasks": done,
				"task_count": total_tasks,
				"completion_percent": app.stats.percent(done, total_tasks),
				"courses": per_course,
				"last_active": last_active.get(student),
				"classes": sorted(in_classes.get(student, [])),
				"assigned_courses": assigned.get(memberships[student].name, []) if student in memberships else [],
				"is_practice": bool(memberships[student].is_practice) if student in memberships else False,
			}
		)
	return {
		"courses": [{"slug": c.name, "title": c.title, "icon": c.icon, "accent_color": c.accent_color, "task_count": tasks} for c, tasks in teaching],
		"students": rows,
	}


@frappe.whitelist(allow_guest=True)
def get_institute_student_attempts(student):
	"""The 20 most recent attempts of one active student of the institute, class or not (no code; get_attempt_code shows it)."""
	from codelab import api as app

	_user, institute = _require_institute_admin()
	found = inst.resolve_handle(text_arg(student, "student", 140)) or ""
	if found not in inst.institute_students(institute):
		_not_found(_("Student"))
	return app._attempts_payload(found, institute)


@frappe.whitelist(allow_guest=True)
def get_institute_student_heatmap(student, course=None, stuck_attempts=None, stuck_time_multiple=None):
	"""One student's heatmap across the tasks of a course (the courses they may open): the same cells as the class heatmap, one row."""
	from codelab import class_heatmap, heatmap

	_user, institute = _require_institute_admin()
	found = inst.resolve_handle(text_arg(student, "student", 140)) or ""
	if found not in inst.institute_students(institute):
		_not_found(_("Student"))
	try:
		thresholds = heatmap.clean_thresholds(stuck_attempts, stuck_time_multiple)
	except ValueError as e:
		raise InvalidAttempt(str(e)) from None
	return class_heatmap.one_student_heatmap(found, course, thresholds, inst.course_limit(found))


@frappe.whitelist(allow_guest=True)
def get_institute_student_cell(student, lesson, task_id):
	"""One cell of a student's heatmap in detail (attempts, time, hints, latest submitted code), for the institute admin."""
	from codelab import class_heatmap

	_user, institute = _require_institute_admin()
	found = inst.resolve_handle(text_arg(student, "student", 140)) or ""
	if found not in inst.institute_students(institute):
		_not_found(_("Student"))
	lesson, task_id = text_arg(lesson, "lesson", 140), text_arg(task_id, "task_id", 140)
	if not frappe.db.exists("Lab Task", {"parent": lesson, "parenttype": "Lab Lesson", "task_id": task_id}):
		_not_found(_("Task"))
	return class_heatmap.cell_payload(found, lesson, task_id, institute)


def _counts_warnings(institute: str) -> list[str]:
	return _institute_row(frappe.get_doc("Lab Institute", institute))["warnings"]


@frappe.whitelist(allow_guest=True, methods=["POST"])
def end_institute_membership(name, institute=None):
	"""End a membership now. Access stops at once; the person's data stays with the institute. They remain on past rosters as history."""
	actor, institute = _require_institute_admin(institute)
	row = frappe.db.get_value("Lab Institute Membership", text_arg(name, "name", 140), ["name", "institute", "user", "role_in_institute"], as_dict=True)
	if not row or row.institute != institute:
		_not_found(_("Membership"))
	if row.user == actor and row.role_in_institute == inst.INSTITUTE_ADMIN and not is_admin(actor):
		frappe.throw(_("You cannot end your own administrator membership. Ask another administrator."), frappe.ValidationError)
	inst.end_membership(row.name)
	audit.log("membership ended", institute, "Lab Institute Membership", row.name, f"{row.user}: {row.role_in_institute}")
	return {"membership": row.name, "status": inst.ENDED}


# ---------------------------------------------------------------------------
# classes and rosters
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True, methods=["POST"])
def save_class(data, institute=None):
	"""Create (no `name`) or change a class of the institute.

	data: name (to change one), title, grade, academic_year, teacher (the lead), teachers (co-teachers), is_practice. Teachers must hold an
	active Teacher membership in the institute. The institute of a class never changes."""
	actor, institute = _require_institute_admin(institute)
	data = _json(data)
	if data.get("name"):
		_class_in(institute, data["name"])
		doc = frappe.get_doc("Lab Class", data["name"])
		created = False
	else:
		doc = frappe.new_doc("Lab Class")
		doc.institute = institute
		created = True
	if "title" in data:
		doc.title = _clean(data, "title", 140)
	if "grade" in data:
		doc.grade = cint(data["grade"])
	if "academic_year" in data:
		doc.academic_year = _clean(data, "academic_year", 20)
	if "is_practice" in data:
		doc.is_practice = 1 if cint(data["is_practice"]) else 0
	if "teacher" in data:
		found = _find_user(_clean(data, "teacher", 140))
		if not found:
			frappe.throw(_("There is no teacher with that email or username."), frappe.DoesNotExistError)
		doc.teacher = found
	if "teachers" in data:
		if not isinstance(data["teachers"], list):
			raise InvalidAttempt(_("The teachers are not valid."))
		extra = []
		for identifier in data["teachers"]:
			found = _find_user(str(identifier).strip())
			if not found:
				frappe.throw(_("There is no teacher {0}.").format(identifier), frappe.DoesNotExistError)
			if found != doc.teacher and found not in extra:
				extra.append(found)
		doc.set("teachers", [{"teacher": t} for t in extra])
	doc.save(ignore_permissions=True) if not created else doc.insert(ignore_permissions=True)
	audit.log("class created" if created else "class changed", institute, "Lab Class", doc.name, doc.title)
	return _class_row(frappe.get_doc("Lab Class", doc.name))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def archive_class(class_name, archived=1, institute=None):
	"""Archive a class (or bring it back). Its roster, attempts, results and certificates are kept; teachers' daily lists hide it."""
	_actor, institute = _require_institute_admin(institute)
	cls = _class_in(institute, class_name)
	status = "Archived" if cint(archived) else "Active"
	frappe.db.set_value("Lab Class", cls.name, "status", status)
	audit.log("class archived" if status == "Archived" else "class restored", institute, "Lab Class", cls.name)
	return {"name": cls.name, "status": status}


def _can_edit_roster(user: str, class_name: str) -> bool:
	if is_admin(user):
		return True
	if not inst.can_access_class(user, class_name):
		return False
	institute = inst.active_institute(user)
	if inst.INSTITUTE_ADMIN in inst.active_roles(user):
		return True
	return bool(frappe.db.get_value("Lab Institute", institute, "teachers_may_edit_rosters"))


def _roster_class(class_name) -> tuple[str, frappe._dict]:
	"""(user, class) for a roster edit by an Institute Admin or, when the institute allows it, a teacher of the class."""
	user = require_user()
	if not in_staff_view(user):
		frappe.throw(_("Only teachers can see classes."), frappe.PermissionError)
	class_name = text_arg(class_name, "class_name", 140)
	if not is_admin(user) and not inst.can_access_class(user, class_name):
		_not_found(_("Class"))
	row = frappe.db.get_value("Lab Class", class_name, ["name", "institute", "status"], as_dict=True)
	if not row:
		_not_found(_("Class"))
	if not _can_edit_roster(user, class_name):
		frappe.throw(_("Only an institute administrator can change this roster."), frappe.PermissionError)
	return user, row


def _students_list(value) -> list[str]:
	if isinstance(value, str):
		try:
			value = frappe.parse_json(value)
		except ValueError:
			value = [value]
	if not isinstance(value, list) or not value or len(value) > MAX_PEOPLE:
		raise InvalidAttempt(_("Choose between 1 and {0} students.").format(MAX_PEOPLE))
	return [str(v).strip() for v in value if str(v).strip()]


@frappe.whitelist(allow_guest=True, methods=["POST"])
def add_class_students(class_name, students):
	"""Add students (emails or usernames) to a class. Each must hold an active Student membership in the class's institute; the others
	come back in `skipped` with the reason and nothing is added for them."""
	user, row = _roster_class(class_name)
	if row.status == "Archived":
		frappe.throw(_("This class is archived. Restore it before changing its roster."), frappe.ValidationError)
	doc = frappe.get_doc("Lab Class", row.name)
	present = {r.student for r in doc.students}
	added, skipped = [], []
	for identifier in _students_list(students):
		found = _find_user(identifier)
		if not found:
			skipped.append({"user": identifier, "reason": "unknown"})
		elif found in present:
			skipped.append({"user": found, "reason": "already_in_class"})
		elif not inst.has_membership_in(found, row.institute, inst.STUDENT):
			skipped.append({"user": found, "reason": "not_a_student_here"})
		elif found == doc.teacher or found in {t.teacher for t in doc.get("teachers")}:
			skipped.append({"user": found, "reason": "is_a_teacher_of_the_class"})
		else:
			doc.append("students", {"student": found})
			present.add(found)
			added.append(found)
	if added:
		doc.save(ignore_permissions=True)
		audit.log("students added to class", row.institute, "Lab Class", row.name, f"{len(added)} added")
	return {"added": added, "skipped": skipped}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def remove_class_student(class_name, student):
	"""Take a student off a class roster. Their attempts and results are kept."""
	user, row = _roster_class(class_name)
	student = inst.resolve_handle(text_arg(student, "student", 140)) or ""
	doc = frappe.get_doc("Lab Class", row.name)
	rows = [r for r in doc.students if r.student == student]
	if not rows:
		_not_found(_("Student"))
	for r in rows:
		doc.remove(r)
	doc.save(ignore_permissions=True)
	audit.log("student removed from class", row.institute, "Lab Class", row.name, student)
	return {"removed": student}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def move_class_student(student, from_class, to_class):
	"""Move a student from one class to another of the same institute in one step (both rosters change or neither does)."""
	_user, institute = _require_institute_admin()
	student = inst.resolve_handle(text_arg(student, "student", 140)) or ""
	source = _class_in(institute, from_class)
	target = _class_in(institute, to_class)
	if source.name == target.name:
		raise InvalidAttempt(_("Choose a different class."))
	if frappe.db.get_value("Lab Class", target.name, "status") == "Archived":
		frappe.throw(_("That class is archived."), frappe.ValidationError)
	a = frappe.get_doc("Lab Class", source.name)
	b = frappe.get_doc("Lab Class", target.name)
	mine = [r for r in a.students if r.student == student]
	if not mine:
		_not_found(_("Student"))
	if any(r.student == student for r in b.students):
		frappe.throw(_("{0} is already in {1}.").format(student, b.title), frappe.ValidationError)
	for r in mine:
		a.remove(r)
	b.append("students", {"student": student})
	a.save(ignore_permissions=True)
	b.save(ignore_permissions=True)
	audit.log("student moved between classes", institute, "Lab Class", b.name, f"{student}: {a.name} -> {b.name}")
	return {"student": student, "from": a.name, "to": b.name}


@frappe.whitelist(allow_guest=True)
def get_roster_candidates(class_name, search=None):
	"""Students of the institute (active Student memberships) who are not on this class's roster, for the "add students" box."""
	user, row = _roster_class(class_name)
	like = f"%{text_arg(search, 'search', 80)}%" if search else "%"
	people = frappe.db.sql(
		f"""
		select distinct u.name, u.full_name, u.username from `tabLab Institute Membership` m inner join `tabUser` u on u.name = m.user
		where m.institute = %s and m.role_in_institute = 'Student' and {inst.active_membership_sql('m')}
			and u.name not in (select cs.student from `tabLab Class Student` cs where cs.parent = %s and cs.parenttype = 'Lab Class')
			and (u.full_name like %s or u.username like %s or u.name like %s)
		order by u.full_name asc limit 50
		""",
		(row.institute, row.name, like, like, like),
		as_dict=True,
	)
	staff_only = is_admin(user) or inst.INSTITUTE_ADMIN in inst.active_roles(user)
	return [{"user": p.name if staff_only else (p.username or p.name), "full_name": p.full_name or p.name, "username": p.username or ""} for p in people]


# ---------------------------------------------------------------------------
# the teacher's class page
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True)
def get_class_page(class_name):
	"""One class for its teachers (and the institute admin): the class, who teaches it, the roster with progress, and the tests set for it.
	`can_edit_roster` tells the page whether to show the roster controls (the server checks again on every change)."""
	from codelab import api
	from codelab.assess import service

	user = require_user()
	if not in_staff_view(user):
		frappe.throw(_("Only teachers can see classes."), frappe.PermissionError)
	staff = is_admin(user) or inst.INSTITUTE_ADMIN in inst.active_roles(user)
	overview = api.get_class_overview(class_name)  # 404 unless the user may reach this class, in this institute
	name = overview["class"]["name"]
	cls = frappe.get_doc("Lab Class", name)
	for row in overview["students"]:  # `user` is already the username: that and the display name are all a teacher sees
		row["username"] = row["user"]
	tests = []
	for test_name in frappe.get_all("Lab Test Class", filters={"parenttype": "Lab Test", "lab_class": name}, pluck="parent"):
		t = service.test_row(test_name)
		if t:
			tests.append(
				{"id": t.name, "title": t.title, "status": service.status_of(t), "start_datetime": str(t.start_datetime), "end_datetime": str(t.end_datetime), "published": bool(t.is_published)}
			)
	tests.sort(key=lambda x: x["start_datetime"], reverse=True)
	return {
		**overview,
		"class": {**overview["class"], "status": cls.status or "Active", "is_practice": bool(cls.is_practice), "institute": cls.institute, "teachers": [_person_row(t, handle=not staff) for t in [cls.teacher] + [r.teacher for r in cls.get("teachers") if r.teacher != cls.teacher]]},
		"tests": tests,
		"can_edit_roster": _can_edit_roster(user, name) and (cls.status or "Active") != "Archived",
	}


MAX_CSV_CHARS = 1_000_000


def _csv_text(value) -> str:
	if not isinstance(value, str) or not value.strip():
		raise InvalidAttempt(_("The file is empty."))
	if len(value) > MAX_CSV_CHARS:
		raise InvalidAttempt(_("The file is too large."))
	return value


@frappe.whitelist(allow_guest=True, methods=["POST"])
def preview_roster_import(csv_text, create_classes=0, institute=None):
	"""Read a CSV of people (see codelab/roster_csv.py for the columns) and say what an import would do, row by row: accounts to create,
	memberships to add, class changes, rows already done, and every error with its line number. Writes nothing."""
	from codelab.roster_import import build_plan

	_user, institute = _require_institute_admin(institute)
	return build_plan(institute, _csv_text(csv_text), create_classes=bool(cint(create_classes)))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def run_roster_import(csv_text, create_classes=0, practice=0, institute=None):
	"""Do the import (all or nothing; it plans again from the same file and refuses when there is any error). `created` lists each NEW
	account with its one-time temporary password for the credentials sheet. Nothing is stored or logged; ask once, keep the sheet."""
	from codelab.roster_import import run_import

	_user, institute = _require_institute_admin(institute)
	return run_import(institute, _csv_text(csv_text), create_classes=bool(cint(create_classes)), is_practice=bool(cint(practice)))


@frappe.whitelist(allow_guest=True)
def get_audit_log(institute=None, limit=100):
	"""The audit trail: who changed which institute, membership, class or roster, and when. Newest first; an institute admin reads their
	own institute's lines only."""
	_user, institute = _require_institute_admin(institute)
	limit = min(max(cint(limit) or 100, 1), 500)
	rows = frappe.get_all(
		"Lab Audit Log", filters={"institute": institute}, fields=["name", "actor", "action", "subject_doctype", "subject", "detail", "at"], order_by="at desc, creation desc", limit_page_length=limit
	)
	names = {r.actor: frappe.db.get_value("User", r.actor, "full_name") for r in rows if r.actor}
	return [{**r, "at": str(r.at), "actor_name": names.get(r.actor) or r.actor} for r in rows]


# ---------------------------------------------------------------------------
# images: the school's logo and signature, and the provider's signature (uploaded in the app, used by every certificate that is drawn)
# ---------------------------------------------------------------------------
MAX_IMAGE_BYTES = 1_000_000
MAX_IMAGE_SIDE = 2400
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
IMAGE_KINDS = {"logo": ("logo", False), "signature": ("signature_image", True)}  # kind -> (field, private file)


def _png_bytes(data) -> bytes:
	"""The bytes of an uploaded PNG, or a clear refusal. Certificates are drawn from PNGs (a transparent background looks right on the page)."""
	import base64
	import binascii

	if not isinstance(data, str) or not data:
		raise InvalidAttempt(_("Choose an image file."))
	if "," in data[:80] and data.startswith("data:"):
		data = data.split(",", 1)[1]
	if len(data) > MAX_IMAGE_BYTES * 4 // 3 + 16:
		raise InvalidAttempt(_("The image is too large (at most 1 MB)."))
	try:
		content = base64.b64decode(data, validate=True)
	except (binascii.Error, ValueError):
		raise InvalidAttempt(_("That is not a valid image file.")) from None
	if len(content) > MAX_IMAGE_BYTES:
		raise InvalidAttempt(_("The image is too large (at most 1 MB)."))
	if not content.startswith(PNG_MAGIC):
		raise InvalidAttempt(_("Use a PNG image (a transparent background looks best)."))
	try:
		import io

		from PIL import Image

		with Image.open(io.BytesIO(content)) as img:
			img.verify()
		with Image.open(io.BytesIO(content)) as img:
			width, height = img.size
	except Exception:
		raise InvalidAttempt(_("That is not a valid PNG image.")) from None
	if width > MAX_IMAGE_SIDE or height > MAX_IMAGE_SIDE or width < 16 or height < 16:
		raise InvalidAttempt(_("The image must be between 16 and {0} pixels on each side.").format(MAX_IMAGE_SIDE))
	return content


def _store_image(doctype: str, name: str, field: str, content: bytes, file_name: str, private: bool) -> str:
	"""Attach the image to the field, replacing (and deleting) the one that was there. Returns the file's URL."""
	old = frappe.db.get_value(doctype, name, field) if doctype != "Lab Certificate Settings" else frappe.db.get_single_value(doctype, field)
	file = frappe.get_doc(
		{
			"doctype": "File", "file_name": file_name, "content": content, "is_private": 1 if private else 0,
			"attached_to_doctype": doctype, "attached_to_name": name, "attached_to_field": field,
		}
	).insert(ignore_permissions=True)  # fmt: skip
	_set_field(doctype, name, field, file.file_url)
	if old and old != file.file_url:
		for stale in frappe.get_all("File", filters={"file_url": old, "attached_to_doctype": doctype, "attached_to_name": name}, pluck="name"):
			frappe.delete_doc("File", stale, ignore_permissions=True, force=True)
	return file.file_url


def _set_field(doctype: str, name: str, field: str, value) -> None:
	if doctype == "Lab Certificate Settings":
		frappe.db.set_single_value(doctype, field, value)
		frappe.clear_cache(doctype=doctype)
	else:
		frappe.db.set_value(doctype, name, field, value)


def _remove_image(doctype: str, name: str, field: str) -> None:
	old = frappe.db.get_single_value(doctype, field) if doctype == "Lab Certificate Settings" else frappe.db.get_value(doctype, name, field)
	_set_field(doctype, name, field, None)
	for stale in frappe.get_all("File", filters={"file_url": old, "attached_to_doctype": doctype, "attached_to_name": name}, pluck="name") if old else []:
		frappe.delete_doc("File", stale, ignore_permissions=True, force=True)


def _organisation_of(institute: str) -> str:
	"""The institute's certificate look (a Lab Organisation); one is made for an institute that has none yet."""
	doc = frappe.get_doc("Lab Institute", institute)
	if not doc.certificate_organisation:
		_ensure_organisation(doc, {}, True)
		doc.save(ignore_permissions=True)
	return doc.certificate_organisation


def _image_kind(kind: str, platform: bool) -> tuple[str, bool]:
	if kind not in IMAGE_KINDS:
		raise InvalidAttempt(_("The image kind is not valid."))
	if kind == "signature" and not platform:
		frappe.throw(_("Only the platform administrator can change a signature."), frappe.PermissionError)
	return IMAGE_KINDS[kind]


@frappe.whitelist(allow_guest=True, methods=["POST"])
def upload_institute_image(kind, data, institute=None):
	"""Upload the institute's `logo` (an institute admin or the platform admin) or its `signature` (the school's signatory, platform admin only)
	as a PNG, base64 in `data`. At most 1 MB and 2400 pixels a side. It replaces the old one; every certificate drawn from now on uses it
	(certificates already issued keep their files). The signature file is private (served only to signed-in users)."""
	user = require_user()
	platform = is_admin(user)
	field, private = _image_kind(kind, platform)
	_u, institute = _require_institute_admin(institute)
	content = _png_bytes(data)
	organisation = _organisation_of(institute)
	url = _store_image("Lab Organisation", organisation, field, content, f"{institute.lower()}-{kind}.png", private)
	audit.log(f"institute {kind} uploaded", institute, "Lab Institute", institute)
	return {"kind": kind, "url": url}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def remove_institute_image(kind, institute=None):
	"""Take the institute's logo or signature away (certificates then print its name as text, or no school signature)."""
	user = require_user()
	field, _private = _image_kind(kind, is_admin(user))
	_u, institute = _require_institute_admin(institute)
	_remove_image("Lab Organisation", _organisation_of(institute), field)
	audit.log(f"institute {kind} removed", institute, "Lab Institute", institute)
	return {"kind": kind}


def _provider_row() -> dict:
	doc = frappe.get_doc("Lab Certificate Settings")
	return {
		"name": doc.provider_name or "",
		"signatory_name": doc.provider_signatory_name or "",
		"signatory_title": doc.provider_signatory_title or "",
		"signature_image": doc.provider_signature_image or "",
	}


@frappe.whitelist(allow_guest=True)
def get_certificate_provider():
	"""Platform admin: who provides the course and signs every certificate (name, signatory, signature)."""
	_require_platform_admin()
	return _provider_row()


@frappe.whitelist(allow_guest=True, methods=["POST"])
def save_certificate_provider(name, signatory_name, signatory_title=""):
	"""Platform admin: change the provider's name and signatory. Every certificate drawn from now on prints them; issued ones keep their files."""
	_require_platform_admin()
	doc = frappe.get_doc("Lab Certificate Settings")
	doc.provider_name = text_arg(name, "name", 140)
	doc.provider_signatory_name = text_arg(signatory_name, "signatory_name", 140)
	doc.provider_signatory_title = (signatory_title or "").strip()[:140]
	doc.save(ignore_permissions=True)
	audit.log("certificate provider changed", None, "Lab Certificate Settings", "Lab Certificate Settings", doc.provider_signatory_name)
	return _provider_row()


@frappe.whitelist(allow_guest=True, methods=["POST"])
def upload_provider_signature(data):
	"""Platform admin: the provider's signature as a PNG (base64), at most 1 MB. Private file."""
	_require_platform_admin()
	content = _png_bytes(data)
	url = _store_image("Lab Certificate Settings", "Lab Certificate Settings", "provider_signature_image", content, "provider-signature.png", True)
	audit.log("certificate provider signature uploaded", None, "Lab Certificate Settings", "Lab Certificate Settings")
	return {"url": url}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def remove_provider_signature():
	_require_platform_admin()
	_remove_image("Lab Certificate Settings", "Lab Certificate Settings", "provider_signature_image")
	audit.log("certificate provider signature removed", None, "Lab Certificate Settings", "Lab Certificate Settings")
	return {}
