"""Request guards and argument readers shared by every whitelisted API module."""

import re

import frappe
from frappe import _

from codelab.exceptions import InvalidAttempt
from codelab.permissions import has_codelab_access, in_staff_view


def require_user(allow_pending_password_change: bool = False) -> str:
	"""The signed-in user, who must have Code Lab access. A user whose password is still the temporary one may do nothing but read
	their session and change the password (`allow_pending_password_change`)."""
	user = frappe.session.user
	if user == "Guest":
		frappe.throw(_("Please log in to use Code Lab."), frappe.AuthenticationError)
	if not has_codelab_access(user):
		frappe.throw(_("You do not have access to Code Lab."), frappe.PermissionError)
	if not allow_pending_password_change:
		from codelab.accounts import must_change_password

		if must_change_password(user):
			frappe.throw(_("Please choose a new password before you continue."), frappe.PermissionError)
	return user


def require_teacher() -> str:
	user = require_user()
	if not in_staff_view(user):
		frappe.throw(_("Only teachers can do this."), frappe.PermissionError)
	return user


def int_arg(value, name: str) -> int:
	"""A whole number from JSON or a form field. Booleans, floats and text like "1e3" are refused."""
	if isinstance(value, bool):
		raise InvalidAttempt(_("{0} must be a whole number.").format(name))
	if isinstance(value, int):
		return value
	if isinstance(value, str) and re.fullmatch(r"-?\d{1,12}", value.strip()):
		return int(value.strip())
	raise InvalidAttempt(_("{0} must be a whole number.").format(name))


def text_arg(value, name: str, max_length: int) -> str:
	if not isinstance(value, str) or not value.strip():
		raise InvalidAttempt(_("{0} is required.").format(name))
	if len(value) > max_length:
		raise InvalidAttempt(_("{0} is too long.").format(name))
	return value.strip()
