import frappe


class InvalidAttempt(frappe.ValidationError):
	"""The request is well formed but the numbers or ids in it are not acceptable. HTTP 400."""

	http_status_code = 400
