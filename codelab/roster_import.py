"""Bulk creation of accounts and memberships from a CSV (see codelab.roster_csv for the columns). Always in two steps:

* `build_plan` reads the file and says, row by row, what would happen (create an account, add a membership, put someone in a class, skip
  because it is already done, or an error). It writes nothing. The page shows it as the preview.
* `run_import` builds the plan again from the same file (it never trusts a preview made earlier), refuses to do anything when the plan has
  an error, and otherwise does it all in one transaction: everything, or nothing.

Who is the same person: an account is matched ONLY by its email, or by an `existing_username` the file names. Two people with the same name are
never merged. A username that is already taken by someone who is not already in this institute is an error, not a match. Importing the same
file again creates nothing twice: rows that are already done come back as "skip".

Passwords: a new account gets a one-time temporary password (codelab.accounts). It is returned to the caller in the answer of `run_import`, once,
for the credentials sheet; it is not logged, stored, emailed or put in the audit log. The user must change it at the first sign-in.
"""

import frappe
from frappe import _

from codelab import audit
from codelab import institutes as inst
from codelab.accounts import create_account, username_taken
from codelab.roster_csv import make_username, normalise_name, parse_roster_csv

CREATE, ADD_MEMBERSHIP, UPDATE, SKIP, ERROR = "create", "add_membership", "update", "skip", "error"
SAVEPOINT = "codelab_roster_import"


def _find_user(identifier: str) -> str | None:
	if not identifier:
		return None
	if frappe.db.exists("User", identifier):
		return identifier
	return frappe.db.get_value("User", {"username": identifier}, "name")


def _full_name(user: str) -> str:
	return frappe.db.get_value("User", user, "full_name") or user


def _is_protected(user: str) -> bool:
	return user in ("Administrator", "Guest") or inst.is_platform_admin(user)


def _classes_of(institute: str) -> dict:
	"""{key: class name} for the institute's classes by ID and by (unique) title; an ambiguous title maps to None."""
	out: dict[str, str | None] = {}
	for row in frappe.get_all("Lab Class", filters={"institute": institute}, fields=["name", "title"]):
		out[row.name.lower()] = row.name
		key = row.title.strip().lower()
		out[key] = None if key in out and out[key] != row.name else row.name
	return out


def _member_of(user: str, institute: str, role: str | None = None) -> bool:
	filters = {"user": user, "institute": institute}
	if role:
		filters["role_in_institute"] = role
	return bool(frappe.db.exists("Lab Institute Membership", filters))


def _same_name_in_institute(institute: str, role: str, name: str, prefix: str) -> list[str]:
	"""Members of the institute with this role and the same name whose username starts like a generated one: the earlier import of this row."""
	users = frappe.db.sql_list(
		"select distinct m.user from `tabLab Institute Membership` m inner join `tabUser` u on u.name = m.user "
		"where m.institute = %s and m.role_in_institute = %s and u.username like %s",
		(institute, role, f"{prefix}%"),
	)
	return [u for u in users if normalise_name(_full_name(u)) == normalise_name(name)]


def build_plan(institute: str, csv_text: str, *, create_classes: bool = False) -> dict:
	rows, problems = parse_roster_csv(csv_text)
	plan: dict = {"rows": [], "problems": list(problems), "warnings": [], "classes_to_create": [], "counts": {}}
	if problems and not rows:
		return _finish(plan, institute)
	classes = _classes_of(institute)
	reserved: set[str] = set()  # usernames planned earlier in this file
	new_class_lead: dict[str, str] = {}  # class title -> the first teacher row that names it
	if create_classes:
		for r in rows:
			if r["class"] and r["role"] == "Teacher" and r["class"].lower() not in classes:
				new_class_lead.setdefault(r["class"].lower(), r["class"])

	def taken(name: str) -> bool:
		return name in reserved or username_taken(name)

	for r in rows:
		item = {
			"line": r["line"], "full_name": r["full_name"], "role": r["role"], "class": r["class"], "username": r["username"], "email": r["email"],
			"action": CREATE, "user": None, "messages": [], "class_name": None, "new_class": False,
		}  # fmt: skip
		plan["rows"].append(item)

		def fail(message: str, item=item):
			item["action"] = ERROR
			item["messages"].append(message)
			plan["problems"].append(f"Line {item['line']}: {message}")

		# ---- the class ----
		if r["class"]:
			key = r["class"].lower()
			if key in classes and classes[key] is None:
				fail(_("{0} matches more than one class. Use the class ID.").format(r["class"]))
				continue
			if key in classes:
				item["class_name"] = classes[key]
				if frappe.db.get_value("Lab Class", item["class_name"], "status") == "Archived":
					fail(_("The class {0} is archived.").format(r["class"]))
					continue
			elif create_classes and key in new_class_lead:
				item["new_class"] = True
				if r["class"] not in plan["classes_to_create"]:
					plan["classes_to_create"].append(r["class"])
			else:
				fail(_("There is no class {0} in this institute.").format(r["class"]) + (" " + _("Create it first, or tick “create missing classes”.") if not create_classes else ""))
				continue
		# ---- who it is ----
		user = None
		if r["existing_username"]:
			user = _find_user(r["existing_username"])
			if not user:
				fail(_("There is no account {0}.").format(r["existing_username"]))
				continue
		elif r["email"]:
			user = _find_user(r["email"]) if frappe.db.exists("User", r["email"]) else None
			if user and normalise_name(_full_name(user)) != normalise_name(r["full_name"]):
				item["messages"].append(_("The account {0} is called {1}; it is used as it is.").format(r["email"], _full_name(user)))
		elif r["username"]:
			existing = _find_user(r["username"])
			if existing:
				if _member_of(existing, institute) and normalise_name(_full_name(existing)) == normalise_name(r["full_name"]):
					user = existing  # the same person, imported earlier
				else:
					fail(_("The username {0} is already taken. To add that person to this institute, use the existing_username column.").format(r["username"]))
					continue
			elif r["username"] in reserved:
				fail(_("The username {0} is used twice in this file.").format(r["username"]))
				continue
		else:
			prefix = "st_" if r["role"] == "Student" else "te_"
			earlier = _same_name_in_institute(institute, r["role"], r["full_name"], prefix)
			if earlier:
				user = earlier[0]
				item["messages"].append(_("Already imported as {0}. Give a username to add a second person with this name.").format(frappe.db.get_value("User", user, "username") or user))
		if user and _is_protected(user):
			fail(_("{0} is a platform administrator and cannot be changed here.").format(user))
			continue
		if user and not frappe.db.get_value("User", user, "enabled"):
			fail(_("The account {0} is disabled.").format(user))
			continue

		if user:
			item["user"] = user
			item["username"] = frappe.db.get_value("User", user, "username") or user
			if not _member_of(user, institute, r["role"]) or not inst.has_membership_in(user, institute, r["role"]):
				item["action"] = ADD_MEMBERSHIP
			elif item["class_name"] and not _on_class(user, item["class_name"], r["role"]):
				item["action"] = UPDATE
			elif item["new_class"]:
				item["action"] = UPDATE
			else:
				item["action"] = SKIP
		else:
			username = r["username"] or make_username(r["full_name"], r["role"], taken)
			if taken(username):
				fail(_("The username {0} is already taken.").format(username))
				continue
			reserved.add(username)
			item["username"] = username
			if r["email"]:
				item["email"] = r["email"]
			item["action"] = CREATE
	return _finish(plan, institute)


def _on_class(user: str, class_name: str, role: str) -> bool:
	if role == "Student":
		return bool(frappe.db.exists("Lab Class Student", {"parent": class_name, "parenttype": "Lab Class", "student": user}))
	lead = frappe.db.get_value("Lab Class", class_name, "teacher")
	return user == lead or bool(frappe.db.exists("Lab Class Teacher", {"parent": class_name, "parenttype": "Lab Class", "teacher": user}))


def _finish(plan: dict, institute: str) -> dict:
	counts = {CREATE: 0, ADD_MEMBERSHIP: 0, UPDATE: 0, SKIP: 0, ERROR: 0}
	for item in plan["rows"]:
		counts[item["action"]] += 1
	counts["rows"] = len(plan["rows"])
	counts["classes_to_create"] = len(plan["classes_to_create"])
	plan["counts"] = counts
	doc = frappe.db.get_value("Lab Institute", institute, ["max_students", "max_teachers"], as_dict=True)
	for role, field, key in (("Student", "max_students", "students"), ("Teacher", "max_teachers", "teachers")):
		limit = int(doc.get(field) or 0)
		adding = sum(1 for i in plan["rows"] if i["role"] == role and i["action"] in (CREATE, ADD_MEMBERSHIP))
		if limit and adding:
			now = frappe.db.sql(
				f"select count(distinct m.user) from `tabLab Institute Membership` m where m.institute = %s and m.role_in_institute = %s and m.is_practice = 0 and {inst.active_membership_sql('m')}",
				(institute, role),
			)[0][0]
			if now + adding > limit:
				plan["warnings"].append(_("This import brings the institute to {0} {1}; its plan allows {2}. Nothing is blocked.").format(now + adding, key, limit))
	plan["can_import"] = not plan["problems"] and counts["rows"] > 0 and (counts[CREATE] + counts[ADD_MEMBERSHIP] + counts[UPDATE]) > 0
	return plan


def run_import(institute: str, csv_text: str, *, create_classes: bool = False, is_practice: bool = False) -> dict:
	"""Do the import, or nothing. Returns the plan's counts and, for each NEW account, its one-time temporary password."""
	plan = build_plan(institute, csv_text, create_classes=create_classes)
	if plan["problems"] or not plan["rows"]:
		plan["created"] = []
		plan["done"] = False
		return plan
	if not plan["can_import"]:
		plan["created"] = []
		plan["done"] = False
		return plan
	frappe.db.savepoint(SAVEPOINT)
	created = []
	try:
		wanted_students: dict[str, list[str]] = {}
		wanted_teachers: dict[str, list[str]] = {}
		lead_for_new: dict[str, str] = {}
		for item in plan["rows"]:
			user = item["user"]
			password = None
			if item["action"] == CREATE:
				user, password = create_account(item["full_name"], email=item["email"] or None, username=item["username"])
			if item["action"] in (CREATE, ADD_MEMBERSHIP):
				inst.add_membership(user, institute, item["role"], is_practice=int(is_practice), note=_("Imported from a file."))
			if password:
				created.append({"user": user, "username": item["username"], "full_name": item["full_name"], "role": item["role"], "class": item["class"], "temporary_password": password})
			key = item["class"].lower() if item["class"] else None
			if key and item["action"] != SKIP:
				if item["role"] == "Student":
					wanted_students.setdefault(key, []).append(user)
				else:
					wanted_teachers.setdefault(key, []).append(user)
					if item["new_class"]:
						lead_for_new.setdefault(key, user)
		by_title = {c.lower(): c for c in plan["classes_to_create"]}
		for key in list(by_title):
			title = by_title[key]
			doc = frappe.get_doc(
				{
					"doctype": "Lab Class", "title": title, "institute": institute, "teacher": lead_for_new[key], "academic_year": "",
					"is_practice": int(is_practice),
				}
			).insert(ignore_permissions=True)  # fmt: skip
			audit.log("class created", institute, "Lab Class", doc.name, f"{title} (import)")
		resolved = _classes_of(institute)
		for key, users in {**wanted_teachers}.items():
			doc = frappe.get_doc("Lab Class", resolved[key])
			listed = {doc.teacher} | {r.teacher for r in doc.get("teachers")}
			for user in dict.fromkeys(users):
				if user not in listed:
					doc.append("teachers", {"teacher": user})
			doc.save(ignore_permissions=True)
		for key, users in wanted_students.items():
			doc = frappe.get_doc("Lab Class", resolved[key])
			present = {r.student for r in doc.students}
			for user in dict.fromkeys(users):
				if user not in present:
					doc.append("students", {"student": user})
			doc.save(ignore_permissions=True)
		counts = plan["counts"]
		audit.log(
			"roster imported", institute, None, None,
			f"{counts[CREATE]} accounts created, {counts[ADD_MEMBERSHIP]} memberships added, {counts[UPDATE]} updated, {counts[SKIP]} skipped",
		)  # counts only: never a name list, never a password
	except Exception:
		frappe.db.rollback(save_point=SAVEPOINT)
		frappe.log_error(title="Roster import failed")  # the traceback only: it holds no password and no row data
		frappe.throw(_("The import failed and nothing was created. Check the file and try again."))
	plan["created"] = created
	plan["done"] = True
	return plan
