import re
from pathlib import Path

import frappe
from frappe import _

from codelab.permissions import has_codelab_access

no_cache = 1

ASSET_URL = "/assets/codelab/frontend/"


def get_context(context):
	if frappe.session.user == "Guest":
		frappe.local.flags.redirect_location = _login_url()
		raise frappe.Redirect

	if not has_codelab_access():
		frappe.throw(_("You do not have access to Code Lab. Ask your teacher or administrator."), frappe.PermissionError)

	context.no_cache = 1
	context.title = _("Code Lab")
	context.lang = frappe.local.lang or "en"
	context.head_tags = _head_tags()


def _prefix():
	"""Path prefix when the site is served below a sub-path (empty on a normal site)."""
	request = getattr(frappe.local, "request", None)
	return (request.script_root if request else "") or ""


def _login_url():
	prefix = _prefix()
	return f"{prefix}/login?redirect-to={prefix}/codelab"


def _head_tags():
	index = Path(frappe.get_app_path("codelab", "public", "frontend")) / "index.html"
	if not index.exists():
		frappe.throw(
			_("The Code Lab front end has not been built. Run `npm ci && npm run build:frappe` in the app's frontend folder."),
			frappe.DoesNotExistError,
		)
	return head_tags(index.read_text(encoding="utf-8"), _prefix())


def head_tags(html: str, prefix: str = "") -> str:
	"""The <script>/<link> tags of the built React app, with its relative paths pointed at our public folder.

	The build uses relative paths (`./assets/x.js`) so the bundle itself does not care where it is
	hosted. Only this page, which knows where Frappe serves /assets, turns them into URLs.
	"""
	head = re.search(r"<head>(.*)</head>", html, re.S).group(1)
	head = re.sub(r"<title>.*?</title>|<meta charset[^>]*>|<meta name=\"viewport\"[^>]*>", "", head, flags=re.S)
	return re.sub(r'(src|href)="\./', rf'\1="{prefix}{ASSET_URL}', head).strip()
