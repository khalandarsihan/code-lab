import frappe
from frappe import _

TEACHER_ROLE = "Code Lab Teacher"
STUDENT_ROLE = "Code Lab Student"

# System Manager acts as the Code Lab admin, so there is no third role.
ROLES = {
	TEACHER_ROLE: {"desk_access": 1},
	# Students only ever use /codelab; they get no access to the desk (/app).
	STUDENT_ROLE: {"desk_access": 0, "home_page": "/codelab"},
}


def after_install():
	ensure_roles()


def after_migrate():
	ensure_roles()


def ensure_roles():
	"""Create the Code Lab roles, or bring them back to the expected settings. Safe to run any time."""
	for name, settings in ROLES.items():
		if frappe.db.exists("Role", name):
			role = frappe.get_doc("Role", name)
			changed = False
			for key, value in settings.items():
				if role.get(key) != value:
					role.set(key, value)
					changed = True
			if changed:
				role.save(ignore_permissions=True)
		else:
			frappe.get_doc({"doctype": "Role", "role_name": name, **settings}).insert(ignore_permissions=True)
	frappe.db.commit()
