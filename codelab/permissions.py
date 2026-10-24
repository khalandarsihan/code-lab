"""Who may do what in Code Lab. System Manager is the admin; there is no separate admin role."""

import frappe

from codelab.install import STUDENT_ROLE, TEACHER_ROLE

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


def has_codelab_access(user=None):
	"""True for admins, teachers and students. Anyone else (and Guest) may not use Code Lab."""
	user = _user(user)
	if user == "Guest":
		return False
	roles = set(frappe.get_roles(user))
	return bool(roles & {ADMIN_ROLE, TEACHER_ROLE, STUDENT_ROLE}) or user == "Administrator"
