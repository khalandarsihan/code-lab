"""Creating Code Lab accounts safely: a one-time temporary password, a forced change at the first sign-in, usernames that are unique
across every institute.

The temporary password exists in memory, in the one answer that hands it to the administrator, and in the sheet they download. It is
never written to a log, stored in plain text, emailed, or put in a document. Frappe keeps only its hash, as for any password.
"""

import re
import secrets

import frappe
from frappe import _
from frappe.utils.password import check_password, update_password

MUST_CHANGE_KEY = "codelab_must_change_password"
MIN_PASSWORD_LENGTH = 10
# No look-alike characters (0/O, 1/l/I): a temporary password is often read from a printed sheet.
PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
USERNAME = re.compile(r"^[a-z0-9][a-z0-9._-]{1,38}[a-z0-9]$")
SYNTHETIC_DOMAIN = "users.codelab.invalid"


def temporary_password() -> str:
	return "".join(secrets.choice(PASSWORD_ALPHABET) for _ in range(12))


def synthetic_email(username: str) -> str:
	"""Frappe needs an email-shaped name for every user. An account without a real address gets one that can never receive mail."""
	return f"{username}@{SYNTHETIC_DOMAIN}"


def has_real_email(user: str) -> bool:
	return not user.endswith("@" + SYNTHETIC_DOMAIN)


def ensure_login_settings() -> None:
	"""Allow signing in with a username as well as an email (accounts without an email have only a username). Idempotent."""
	if not frappe.db.get_single_value("System Settings", "allow_login_using_user_name"):
		frappe.db.set_single_value("System Settings", "allow_login_using_user_name", 1)


def username_taken(username: str) -> bool:
	return bool(frappe.db.exists("User", {"username": username}) or frappe.db.exists("User", synthetic_email(username)))


def create_account(full_name: str, *, email: str | None = None, username: str | None = None, roles=()) -> tuple[str, str]:
	"""Create an enabled Website User and return (user name, temporary password). The user must change the password at the first sign-in.
	Without an email the account is named after the username (see synthetic_email)."""
	full_name = (full_name or "").strip()
	if not full_name:
		frappe.throw(_("A full name is required."))
	if not email and not username:
		frappe.throw(_("An email or a username is required."))
	if username:
		username = username.strip().lower()
		if not USERNAME.match(username):
			frappe.throw(_("A username uses 3 to 40 lower-case letters, digits, dots, dashes and underscores."))
		if username_taken(username):
			frappe.throw(_("The username {0} is already taken.").format(username))
	name = (email or synthetic_email(username)).strip().lower()
	if frappe.db.exists("User", name):
		frappe.throw(_("{0} already has an account.").format(name))
	first, _sep, last = full_name.partition(" ")
	doc = frappe.get_doc(
		{
			"doctype": "User",
			"email": name,
			"first_name": first,
			"last_name": last.strip(),
			"username": username,
			"send_welcome_email": 0,
			"enabled": 1,
			"user_type": "Website User",
			"roles": [{"role": r} for r in roles],
		}
	)
	doc.flags.ignore_password_policy = True
	doc.insert(ignore_permissions=True)
	password = temporary_password()
	update_password(doc.name, password)
	frappe.defaults.set_user_default(MUST_CHANGE_KEY, "1", user=doc.name)
	return doc.name, password


def reset_password(user: str) -> str:
	"""Give the account a new one-time temporary password (returned once, never stored or logged). The person must change it at the next
	sign-in, and every session they have open is ended."""
	password = temporary_password()
	update_password(user, password)
	frappe.defaults.set_user_default(MUST_CHANGE_KEY, "1", user=user)
	try:
		frappe.sessions.clear_sessions(user, force=True)
	except Exception:
		frappe.log_error(title="Code Lab: could not end the sessions of a reset account")
	return password


def must_change_password(user: str) -> bool:
	if user in ("Administrator", "Guest"):
		return False
	return frappe.db.get_value("DefaultValue", {"parent": user, "defkey": MUST_CHANGE_KEY, "parenttype": "__default"}, "defvalue") == "1"


def change_own_password(user: str, old_password: str, new_password: str) -> None:
	"""Replace the password after checking the old one. Clears the forced-change flag. Raises ValidationError for a weak or unchanged password."""
	if not isinstance(new_password, str) or len(new_password) < MIN_PASSWORD_LENGTH:
		frappe.throw(_("The new password must be at least {0} characters.").format(MIN_PASSWORD_LENGTH))
	if new_password == old_password:
		frappe.throw(_("Choose a password different from the temporary one."))
	if len(new_password) > 128:
		frappe.throw(_("The new password is too long."))
	try:
		check_password(user, old_password)
	except frappe.AuthenticationError:
		frappe.throw(_("The current password is not right."), frappe.AuthenticationError)
	update_password(user, new_password)
	frappe.defaults.clear_user_default(MUST_CHANGE_KEY, user=user)
