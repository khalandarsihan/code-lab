"""Students and teachers never use the desk, so they should be Website Users.

Frappe decides the user type from the roles: a user whose roles all have no desk access is a Website
User. Code Lab Teacher used to have desk access, so existing teachers are still System Users. This
recalculates the type for every user who has a Code Lab role (users who also have a desk role, such
as System Manager, stay System Users). Safe to run again.
"""

import frappe

from codelab.install import STUDENT_ROLE, TEACHER_ROLE, ensure_roles


def execute():
	ensure_roles()  # the teacher role loses desk access first
	names = frappe.get_all(
		"Has Role", filters={"role": ["in", [STUDENT_ROLE, TEACHER_ROLE]], "parenttype": "User"}, pluck="parent"
	)
	for name in set(names):
		if name in ("Administrator", "Guest"):
			continue
		roles = frappe.get_all("Has Role", filters={"parent": name, "parenttype": "User"}, pluck="role")
		has_desk_role = bool(frappe.db.exists("Role", {"name": ["in", roles], "desk_access": 1}))
		wanted = "System User" if has_desk_role else "Website User"
		current = frappe.db.get_value("User", name, "user_type")
		# A custom user type is a deliberate choice: leave it alone.
		if current != wanted and current in ("System User", "Website User"):
			frappe.db.set_value("User", name, "user_type", wanted, update_modified=False)
