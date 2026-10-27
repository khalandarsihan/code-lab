import frappe
from frappe import _

from codelab.www.codelab import _head_tags

no_cache = 1


def get_context(context):
	"""The public verification page at /verify/<certificate ID> is the React app's shell (no data in it, so a link preview shows nothing).

	The app reads the ID from the address, asks `codelab.api.verify_certificate` (open to everyone, rate limited) and shows the answer.
	The ID is never put into this page by the server."""
	context.no_cache = 1
	context.title = _("Verify a certificate")
	context.lang = frappe.local.lang or "en"
	context.head_tags = _head_tags()
